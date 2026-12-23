# VectorCast

VectorCast is an experimental map of weather-driven tick questing suitability and recent bird observations across all 50 U.S. states and Washington, D.C. It is a standalone continuation of the [HackRPI 2026 team project](https://github.com/brzozs/VectorCast-HACKRPI2026), not a modification of the hackathon submission.

The map presents a relative **weather suitability index** by state and forecast date, alongside separate counts of recent bird observation records. It is not a medical or public-health prediction tool.

## Run locally

Prerequisites: Node.js 24, npm, Python 3.12+.

```bash
npm --prefix web ci
npm --prefix web run dev
```

Open the local URL Vite prints. The map works without a published data snapshot and explicitly indicates unavailable data; nothing is fabricated to fill the gaps.

To retrieve current data, run these commands from the repository root before starting or refreshing the frontend:

```bash
python3 -u -m pipeline --region US --output pipeline/output/latest.json &&
python3 -m pipeline.publish &&
(python3 -m pipeline.bird_observations || test "$?" -eq 2)
```

The data collector has no Python package dependencies or required credentials. Allow a few minutes, and avoid simultaneous or repeated national refreshes. Bird collector exit code 2 means usable but partial state coverage; any other collection error stops the sequence. The collector stages public data separately from local caches.

For a production preview:

```bash
npm --prefix web run build
npm --prefix web run preview
```

## Docker

Build and serve the web app with Docker Compose:

```bash
docker compose up --build
```

Open [http://127.0.0.1:8080/](http://127.0.0.1:8080/). The image uses Node 24 for the locked build and Nginx for static serving. If you want fresh data, run the Python collection commands above **before** building and rebuild after refreshing. A build without snapshots is a valid, explicitly unavailable-data demo. The image build itself does not collect provider data or require API keys, and it does not copy the raw pipeline outputs or caches.

Stop with `docker compose down`.

## How the data works

- **Weather and soil:** Open-Meteo provides up to seven UTC forecast days. A uniform 150 km lattice (with fallback points for disconnected land components) covers 51 jurisdictions. Python calculates an experimental weather suitability value from soil temperature, soil moisture, humidity and vapour pressure deficit. The product of four bounded factors uses the highest valid hourly score for each point/day; at least 18 valid hours are required. The displayed state value averages available point scores, and unknown points remain unknown.
- **Bird observations:** A separate count-only iNaturalist API collection uses recent research-grade bird (Aves) observation records filtered to CC0. Counts are not individual birds, abundance, confirmed migration, landings, tick transport or population estimates; participation and reporting vary. Failed state queries remain unavailable, not zero.
- **Migration context:** External BirdCast dashboard links provide separately described nocturnal overflight estimates during covered seasons. No BirdCast radar archive or eBird data are redistributed, and bird counts do not alter weather suitability.
- **Limits:** The index is a weather-only heuristic for experimentally favorable questing conditions, **not a calibrated tick-survival probability, a measure of tick presence, or a forecast of disease risk**. Climate-model inputs are not local soil measurements, and a state average does not establish county-level or trail-level conditions. Weather, observation windows and retrieval timestamps are separate.

See [pipeline documentation](pipeline/README.md) for precise calculations, source limits and generated data formats. See [map geography](web/public/data/README.md) for boundaries and attribution.

Data sources: [Open-Meteo](https://open-meteo.com/en/docs) ([terms and attribution](https://open-meteo.com/en/terms), CC BY 4.0 data); [iNaturalist](https://api.inaturalist.org/v1/docs/) ([API recommended practices](https://www.inaturalist.org/pages/api+recommended+practices), CC0 observation filter); [BirdCast migration dashboards](https://birdcast.org/migration-tools/migration-dashboard/) (external links). Geography includes U.S. Census and Natural Earth boundaries. The free Open-Meteo API is subject to noncommercial-use and rate-limit terms.

## Verify and host on GitHub Pages

```bash
python3 -m unittest discover -s pipeline/tests -q
npm --prefix web test
npm --prefix web run build -- --base /VectorCast/
```

The ordinary CI workflow runs deterministic Python and frontend tests, validates a project-path build, and smoke-tests the Docker image; it **never** makes live weather or wildlife requests.

Hosting requires enabling GitHub Pages with **GitHub Actions** as its source and creating the repository Actions variable `PAGES_ENABLED` with the value `true`. The refresh workflow is otherwise skipped. After both are configured, manually run **Refresh ecology and deploy to Pages** from the default branch for the first publication. Its schedule subsequently runs at 06:17 and 18:17 UTC, a 12-hour cadence; GitHub scheduling can be delayed. The default 150 km grid has 501 weather samples per refresh (1,002 nominal location-level calls per day on that schedule). Weather batches are paced at four locations per second, with at most one run-wide retry of a transient failure after a 20-second backoff (at most 565 location-level calls per refresh, or 1,130 for two scheduled refreshes). Rate-limit responses (HTTP 429) are not retried. This leaves headroom below the current free daily limit. Bird queries are paced and limited to statewide counts. It publishes only the generated public snapshots and Vite output, using Pages' actual base path. Failed collection/build/deploy jobs leave the last successful site intact; displayed timestamps allow users to recognize stale information. Partial snapshots explicitly distinguish unavailable states and sources.

Do not place any credential, raw collection cache, or individual record in the public directory or repository. Only enable the hosted refresh after the data-source and deployment workflow have been reviewed.

## Credits and license

The original HackRPI 2026 project was developed by **Sebastian Brzozowski, Marco Svec, and Matei Stoica**. The standalone project continues that team's map and ecology pipeline from [upstream commit `6131956`](https://github.com/brzozs/VectorCast-HACKRPI2026/commit/6131956ff1d12d216b9ea6eb4770c1e0a6a5a5c9). Sebastian's continuing work builds on their shared foundation. The original repository remains separate.

MIT licensed source; the original [license notice](LICENSE) is retained. Dataset licenses and provider terms are independent of the source-code license.

### Agent verification

After `npm --prefix web ci`, run `bash scripts/check.sh` for the same deterministic Python/JS tests, typecheck and project-path build used in CI. Work on a separate branch and open a reviewed PR; the normal check job never collects live data, publishes, or uses deployment credentials. The existing scheduled refresh is unchanged.

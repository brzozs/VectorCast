"""Run with python3 -m pipeline from the repository root."""

import argparse
import json
import sys
from datetime import datetime, timezone
from functools import partial
from pathlib import Path

from .snapshot import build_snapshot, validate_sampling_locations, write_snapshot_atomically
from .sources import SourceError, utc_timestamp
from .coverage import DEFAULT_SAMPLING_SPACING_KM, generate_sampling_locations
from .national_snapshot import publish_national_snapshot
from .weather_grid import fetch_weather_grid

PACKAGE_DIRECTORY = Path(__file__).resolve().parent


def _retrieve_source(provider_function, clock, *parameters):
    started_at = clock()
    source = provider_function(*parameters, started_at)
    completed_at = clock()
    return {**source, "request_started_at": utc_timestamp(started_at), "request_completed_at": utc_timestamp(completed_at),
        "retrieved_at": source.get("data_retrieved_at", utc_timestamp(completed_at))}


def main(arguments=None, generated_at=None):
    parser = argparse.ArgumentParser(description="Build timestamped public ecology evidence and experimental weather-suitability frames.")
    parser.add_argument("--region", default="US", help="US (all 50 states + DC) or a supported state")
    parser.add_argument("--locations", type=Path, help="Optional JSON list of named reference points; otherwise use the common state grid")
    parser.add_argument("--boundaries", type=Path, default=PACKAGE_DIRECTORY.parent / "web/public/data/states.geojson")
    parser.add_argument("--grid-spacing-km", type=float, default=DEFAULT_SAMPLING_SPACING_KM, help="Uniform national/state grid spacing (default: 100 km)")
    parser.add_argument("--forecast-days", type=int, choices=range(1, 8), default=7)
    parser.add_argument("--output", type=Path, default=PACKAGE_DIRECTORY / "output/latest.json")
    options = parser.parse_args(arguments)
    clock = (lambda: generated_at) if generated_at is not None else (lambda: datetime.now(timezone.utc))
    try:
        boundaries = json.loads(options.boundaries.read_text()) if options.locations is None else None
        locations = validate_sampling_locations(json.loads(options.locations.read_text()) if options.locations is not None
            else generate_sampling_locations(boundaries, options.region, options.grid_spacing_km))
        # Pin one UTC forecast window at run start so a run crossing midnight stays consistent.
        forecast_start_date = clock().date()
        collect_weather = partial(fetch_weather_grid, cache_directory=options.output.parent / "weather-cache", clock=clock,
            progress_callback=lambda message: print(message, flush=True))
        weather = _retrieve_source(collect_weather, clock, locations, forecast_start_date, options.forecast_days)
        # Release weather publication deliberately excludes individual observation
        # records and all bird/radar adjustments. Statewide bird counts have a
        # separate sidecar and are never a model input.
        collected_at = clock()
        unavailable = {"status": "unavailable", "retrieved_at": utc_timestamp(collected_at),
            "observations": [], "window_complete": False,
            "errors": ["Individual observation records are not collected or published in this release."]}
        snapshot = build_snapshot(locations, weather, {**unavailable, "provider": "ebird"},
            {**unavailable, "provider": "inaturalist"}, collected_at, region_code=options.region)
        if options.region == "US" and options.locations is None:
            publish_national_snapshot(snapshot, boundaries, options.output)
        else:
            write_snapshot_atomically(snapshot, options.output)
    except (SourceError, ValueError, OSError, TypeError) as error:
        detail = f" HTTP {error.http_status}" if isinstance(error, SourceError) and error.http_status else ""
        print(f"Weather refresh failed ({type(error).__name__}{detail}); previous output preserved.", file=sys.stderr)
        return 1
    print(f"Published {len(snapshot['frames'])} weather frames for {len(locations)} weather locations to {options.output}")
    print("Individual sightings and tick records intentionally unavailable; bird counts use a separate sidecar.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

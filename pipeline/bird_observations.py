"""Publish recent statewide iNaturalist observation-record counts, never individual records."""
from __future__ import annotations

import argparse
import sys
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import urlencode

from .coverage import STATE_CODES
from .snapshot import write_public_json_atomically
from .sources import SourceError, request_json, utc_timestamp

# iNaturalist standard U.S. first-level places, verified via GET /v1/places/2,3,...,52.
# These are provider place identifiers, not Census FIPS codes.
PLACE_IDS = dict(zip(
    "MA NE DE DC AK VA RI NM OR HI OK ND CA WY MT ME TX AL IN FL ID GA IA KS KY LA MO MI NC OH WI WV CO IL AR MS MN MD AZ NH PA SC SD TN WA VT NY CT NV NJ UT".split(),
    range(2, 53), strict=True,
))
assert PLACE_IDS.keys() == STATE_CODES
INAT_OBSERVATIONS = "https://api.inaturalist.org/v1/observations"
# One request per state; 1.1 seconds between starts is below the requested 60/min rate.
MINIMUM_REQUEST_INTERVAL_SECONDS = 1.1


def observation_window(now: datetime) -> tuple[str, str]:
    """Seven complete local calendar dates shared by all U.S. states (UTC-10 latest)."""
    if now.utcoffset() is None:
        raise ValueError("Bird observation retrieval time needs an explicit UTC offset")
    last_complete_date = now.astimezone(timezone(timedelta(hours=-10))).date() - timedelta(days=1)
    first_date = last_complete_date - timedelta(days=6)
    return first_date.isoformat(), last_complete_date.isoformat()


def count_observations(place_id: int, window_start: str, window_end: str, requester=request_json) -> int:
    query = urlencode({
        "taxon_id": 3,  # Aves
        "quality_grade": "research",
        "license": "cc0",
        "place_id": place_id,
        "d1": window_start,
        "d2": window_end,
        "per_page": 0,
    })
    payload = requester(f"{INAT_OBSERVATIONS}?{query}")
    count = payload.get("total_results") if isinstance(payload, dict) else None
    if type(count) is not int or count < 0 or payload.get("results") != []:
        raise SourceError("iNaturalist did not return a valid count-only result")
    return count


def collect_bird_observations(now: datetime, *, requester=request_json,
                              sleep=time.sleep, monotonic=time.monotonic) -> dict:
    start, end = observation_window(now)
    generated_at = utc_timestamp(now)
    states = {f"US-{code}": {"count": None, "status": "unavailable"} for code in sorted(STATE_CODES)}
    available = 0
    consecutive_failures = 0
    previous_request_started = None
    for code, place_id in sorted(PLACE_IDS.items()):
        if previous_request_started is not None:
            sleep(max(0.0, MINIMUM_REQUEST_INTERVAL_SECONDS - (monotonic() - previous_request_started)))
        previous_request_started = monotonic()
        try:
            count = count_observations(place_id, start, end, requester)
        except SourceError as error:
            consecutive_failures += 1
            # Respect rate limits and do not repeatedly wait on an unavailable provider.
            if error.http_status in (401, 403, 429) or consecutive_failures >= 3:
                break
        else:
            states[f"US-{code}"] = {"count": count, "status": "available"}
            consecutive_failures = 0
            available += 1
    if available == 0:
        raise SourceError("No usable statewide iNaturalist counts; previous publication preserved")
    return {
        "generated_at": generated_at,
        "stale_after": utc_timestamp(now + timedelta(hours=24)),
        "window_start": start,
        "window_end": end,
        "source": {
            "name": "iNaturalist",
            "url": "https://www.inaturalist.org/",
            "status": "available" if available == len(states) else "partial",
            "license": "CC0",
            "taxon": "Aves",
            "quality_grade": "research",
            "count_definition": "Observation records, not number of birds, landings, migration, or tick transport.",
        },
        "states": states,
    }


def main(arguments=None, *, now=None, requester=request_json, sleep=time.sleep, monotonic=time.monotonic) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=Path(__file__).resolve().parents[1] / "web/public/data/bird-observations.json")
    options = parser.parse_args(arguments)
    if now is None:
        now = datetime.now(timezone.utc)
    try:
        snapshot = collect_bird_observations(now, requester=requester, sleep=sleep, monotonic=monotonic)
        write_public_json_atomically(snapshot, options.output)
    except (SourceError, ValueError, OSError, TypeError):
        # Do not include provider bodies or arbitrary errors in logs.
        print("Bird count refresh failed; prior output preserved.", file=sys.stderr)
        return 1
    successful = sum(state["status"] == "available" for state in snapshot["states"].values())
    print(f"Published count-only bird observations for {successful}/51 jurisdictions; missing jurisdictions are null.")
    return 0 if successful == len(snapshot["states"]) else 2


if __name__ == "__main__":
    raise SystemExit(main())

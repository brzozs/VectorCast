#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
python3 -m unittest discover -s pipeline/tests -q
npm --prefix web test
npm --prefix web run build -- --base /VectorCast/

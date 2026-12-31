#!/bin/sh
# Regenerate every registered CellML model into crates/cellml-models/src/.
# Run from anywhere; add new models below and to crates/cellml-models/src/lib.rs.
set -e
SCIENCE="$(cd "$(dirname "$0")/.." && pwd)"
cd "$SCIENCE"

gen() { python3 tools/cellml_to_rust.py "reference/cellml/$1.cellml" "$2" --out "crates/cellml-models/src/$2.rs"; }

gen smith_chase_nokes_shaw_wake_2004 smith2004
gen ohara_rudy_2011_endo ohara_rudy_2011

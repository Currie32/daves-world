#!/bin/sh
# Build the simulator for the browser and copy it into the frontend.
#   ./build-wasm.sh        (from science/)
set -e
cd "$(dirname "$0")"
cargo build -p engine-wasm --release --target wasm32-unknown-unknown
mkdir -p ../frontend/public/engine
cp target/wasm32-unknown-unknown/release/engine_wasm.wasm ../frontend/public/engine/engine.wasm
ls -l ../frontend/public/engine/engine.wasm

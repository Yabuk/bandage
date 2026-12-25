#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
blood build bandage-wasm --target wasm32-unknown-unknown --emit cdylib --release -o web/bandage.wasm
cp web/bandage.wasm docs/bandage.wasm
ls -lh web/bandage.wasm docs/bandage.wasm

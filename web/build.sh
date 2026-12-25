#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
blood build bandage --target wasm32-unknown-unknown --emit cdylib --release -o web/bandage.wasm
ls -lh web/bandage.wasm

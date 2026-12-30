#!/usr/bin/env bash
# Rebuilds runtimes/zig/zig.wasm.gz: the official Zig compiler, compiled to WebAssembly by
# itself. Only needed for a new Zig version. The result is in git, because Codeberg is too
# often unavailable to fetch the source on every deployment.
# Usage: ZIG="python3 -m ziglang" scripts/build-zig-compiler.sh
set -euo pipefail

version=0.17.1
commit=be248cc1fdc3cc654f9ec8ba68514bcb93b204fe
output=$(cd "$(dirname "$0")/.." && pwd)/runtimes/zig/zig.wasm.gz
read -ra zig <<< "${ZIG:-zig}"

source=$(mktemp -d)
trap 'rm -rf "$source"' EXIT
for attempt in 1 2 3 4 5 6; do
    git clone -q --depth 1 --branch "$version" https://codeberg.org/ziglang/zig "$source/zig" && break
    rm -rf "$source/zig"
    sleep $((attempt * 20))
done
cd "$source/zig"
[ "$(git rev-parse HEAD)" = "$commit" ] || { echo "Zig $version is at an unexpected commit" >&2; exit 1; }

"${zig[@]}" build -Dtarget=wasm32-wasi -Doptimize=small -Dno-lib -Ddev=wasm \
    -Dversion-string="$version" --prefix "$source/out"
gzip -9nc "$source/out/bin/zig.wasm" > "$output"
echo "Wrote $output"

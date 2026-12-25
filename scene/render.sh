#!/bin/bash
# Builds the hero's renderer. Run from WSL.
#   ./render.sh            a Windows program in out/scene.exe (needs Visual Studio Build Tools)
#   ./render.sh linux      a Linux program in out/scene (needs an OpenGL 4.6 driver)
# Blood wants a path dependency to be a workspace member, and a fetched C package may not see
# windows.h, so the build runs in a copy under out/ where bandage and Crimson sit beside the scene.
set -euo pipefail
cd "$(dirname "$0")"
blood=$(command -v blood || echo ~/.blood/bin/blood)
here=$PWD
copy=$here/out/build
rm -rf "$copy/scene" "$copy/bandage"
mkdir -p "$copy/scene" "$copy/bandage"
cp ./*.blood "$copy/scene/"
(cd .. && git ls-files -co --exclude-standard | grep -v -e '^scene/' -e '^docs/' -e '^web/' -e '^cli/' -e '^wasm/' | grep -e '\.blood$' | xargs -I{} cp {} "$copy/bandage/")
sed -i 's#path: "\.\." }#path: "../bandage" }#' "$copy/scene/package.blood"
if [ ! -d "$copy/crimson" ]; then
    git clone --depth 1 --branch main https://github.com/Yabuk/crimson.git "$copy/crimson"
fi
sed -i -E '/name: "crimson"/ s#source: \.Git \{[^}]*\}, caps: \[[^]]*\]#source: .Path { path: "../crimson" }#' "$copy/scene/package.blood"
# Grants belong to the root of a workspace.
sed -i '/^    grants: \[/,/^    \]/d' "$copy/bandage/package.blood"
echo 'Workspace {
    members: ["scene", "bandage", "crimson"]
    grants: [Grant { via: ["watch", "walk"], caps: [.Env, .Fs], allow_ffi: true }]
}' > "$copy/workspace.blood"
cd "$copy"
"$blood" pkg lock > /dev/null
if [ "${1:-windows}" = linux ]; then
    "$blood" build scene.main --release -o "$here/out/scene"
else
    vc="$(ls -d "/mnt/c/Program Files"*"/Microsoft Visual Studio/2022/"*"/VC/Tools/MSVC/"* | tail -1)"
    kits="/mnt/c/Program Files (x86)/Windows Kits/10"
    sdk="$(ls "$kits/Lib" | tail -1)"
    export LIB="$vc/lib/x64;$kits/Lib/$sdk/um/x64;$kits/Lib/$sdk/ucrt/x64"
    export INCLUDE="$vc/include;$kits/Include/$sdk/ucrt;$kits/Include/$sdk/um;$kits/Include/$sdk/shared"
    "$blood" build scene.main --release --target x86_64-pc-windows-msvc -o "$here/out/scene.exe"
fi

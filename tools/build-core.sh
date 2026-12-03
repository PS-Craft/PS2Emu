#!/bin/sh
# Baut den Play!-Kern (Play.js + Play.wasm) mit Emscripten und kopiert ihn nach web/.
# Voraussetzung: emcc im PATH (oder EM_CONFIG gesetzt), cmake, ninja, git.
set -e
ROOT=$(cd "$(dirname "$0")/.." && pwd)
SRC=${PLAY_SRC:-$ROOT/../Play-}
[ -d "$SRC" ] || GIT_LFS_SKIP_SMUDGE=1 git clone --depth 1 --recurse-submodules --shallow-submodules https://github.com/jpd002/Play- "$SRC"
cd "$SRC"
# Neue Emscripten-Versionen akzeptieren dieses Flag nicht mehr
sed -i '/USE_ES6_IMPORT_META/d' Source/ui_js/CMakeLists.txt
# Native Wasm-Exceptions statt JS-invoke_-Wrapper (schneller, kleiner)
sed -i "s/-fexceptions/-fwasm-exceptions/" "$SRC/deps/Dependencies/cmake-modules/Header.cmake" "$SRC/deps/CodeGen/CMakeLists.txt"
# (core.patch basiert auf dem Stand NACH diesem sed)
# Eigene Erweiterungen (Pause/Reset/Savestates/Speed/Aufloesung/Aspect/Mute/Analog+Buttons, /persist-Basispfad,
# IDBFS-Export) einspielen - idempotent: bereits angewendet -> ueberspringen.
PATCH="$ROOT/tools/core.patch"
if git apply --check "$PATCH" 2>/dev/null; then
  git apply "$PATCH"
elif git apply --reverse --check "$PATCH" 2>/dev/null; then
  echo "core.patch bereits angewendet"
else
  echo "core.patch passt nicht zum Play!-Checkout (anderer Commit?)" >&2; exit 1
fi
TC=$(dirname "$(command -v emcc)")/cmake/Modules/Platform/Emscripten.cmake
cmake --preset wasm-ninja -DCMAKE_TOOLCHAIN_FILE="$TC" -DCMAKE_CXX_FLAGS="-include cstdlib -include cstdint -include cstring"
cmake --build --preset wasm-ninja-release --target Play
OUT=build_cmake/build/wasm-ninja/Source/ui_js/Release
cp "$OUT/Play.js" "$OUT/Play.wasm" "$ROOT/web/"

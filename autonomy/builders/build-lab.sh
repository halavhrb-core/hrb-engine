#!/bin/bash
# Compile once on the current CPU for isolated acceptance. No download or system install.
set -euo pipefail
umask 077
[ "$#" = 2 ] || { echo 'usage: bash build-lab.sh upstream-b11548.tar.gz NEW_DIRECTORY' >&2; exit 64; }
[[ -f "$1" && ! -L "$1" ]] || exit 66
source_sha=e0bedc5468083246e28ab0f45468b3557b2ca9aa8918147ada4eabc4ba3090be
for program in cmake ninja tar sha256sum; do command -v "$program" >/dev/null; done
mkdir -- "$2"
cp -- "$1" "$2/source.tar.gz"
cd -- "$2"
printf '%s  source.tar.gz\n' "$source_sha" | sha256sum -c -
tar --no-same-owner -xzf source.tar.gz
cmake -G Ninja -S llama.cpp-b11548 -B lab \
 -DCMAKE_BUILD_TYPE=Release -DCMAKE_CXX_FLAGS_RELEASE='-O1 -DNDEBUG -g0' -DCMAKE_C_FLAGS_RELEASE='-O2 -DNDEBUG -g0' \
 -DLLAMA_BUILD_NUMBER=11548 -DLLAMA_BUILD_COMMIT=781dbc5ac98921dbdb5e5b2ec5b7a50960e937d4 \
 -DLLAMA_BUILD_TESTS=OFF -DLLAMA_BUILD_EXAMPLES=OFF -DLLAMA_BUILD_APP=OFF -DLLAMA_BUILD_SERVER=ON \
 -DLLAMA_BUILD_UI=OFF -DLLAMA_USE_PREBUILT_UI=OFF -DLLAMA_OPENSSL=OFF -DLLAMA_SUBPROCESS=OFF \
 -DGGML_NATIVE=ON -DGGML_OPENMP=ON -DGGML_CCACHE=OFF -DFETCHCONTENT_FULLY_DISCONNECTED=ON \
 -DBUILD_SHARED_LIBS=OFF -DLLAMA_ALL_WARNINGS=OFF -DGGML_ALL_WARNINGS=OFF
cmake --build lab --target llama-server --parallel 4
sha256sum lab/bin/llama-server | tee SHA256SUMS

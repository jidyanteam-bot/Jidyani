#!/usr/bin/env bash
# Downloads the parts that are too large for git and puts them in app/ai: the speech engine and the Arabic model.
# Every file is pinned by its SHA-256, so the build always contains exactly what was tested.
set -euo pipefail
cd "$(dirname "$0")/app"; mkdir -p ai/assets/ai ai/libs
HF=https://huggingface.co/vladadu/stt-ar-fastconformer-sherpa-onnx/resolve/d5c6da24c02108937bb393f907f5d5bf04777381
GH=https://github.com/k2-fsa/sherpa-onnx/releases/download
get() { # file, address, sha256
  if ! echo "$3  $1" | sha256sum -c --status 2>/dev/null; then
    curl -fsSL --retry 5 --retry-delay 5 --retry-all-errors -o "$1.part" "$2"; echo "$3  $1.part" | sha256sum -c --quiet; mv "$1.part" "$1"; echo "got $1"
  fi
}
# sherpa-onnx, Apache-2.0
get ai/libs/sherpa-onnx.aar "$GH/v2.0.4/sherpa-onnx-2.0.4.aar" 1a0408dd0b315e20c2f7a340476c56e5581e923f44e0dc38e9f7750640905efc
# NVIDIA stt_ar_fastconformer_hybrid_large_pc_v1.0, CC-BY-4.0, converted to ONNX int8
get ai/assets/ai/encoder.int8.onnx "$HF/encoder.int8.onnx" fc3315c9b0fc17d066bd00cb50f927ae9a2c1375c237c79b0362747131dd5440
get ai/assets/ai/decoder.int8.onnx "$HF/decoder.int8.onnx" 396ec592952edb3cd129cda92c9e71ec5c47b51cb1e6cd9f631accc9a608789f
get ai/assets/ai/joiner.int8.onnx "$HF/joiner.int8.onnx" 0dd981f261e96cd111626a64e558f8978714c3244109674ba4604d4162b7deea
get ai/assets/ai/tokens.txt "$HF/tokens.txt" b5d39b52143723e71d997ed5dd8a68aa5facbd0a7c84a47669f83b0033d33164
# Silero VAD, MIT
get ai/assets/ai/silero_vad.onnx "$GH/asr-models/silero_vad.onnx" 9e2449e1087496d8d4caba907f23e0bd3f78d91fa552479bb9c23ac09cbb1fd6

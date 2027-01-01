#!/usr/bin/env bash
# Downloads the recognition models, which are too large for git, into ai/. Every file is pinned by its SHA-256,
# so the build always contains exactly what was tested. The speech model is the same one as in the Android app.
set -euo pipefail
cd "$(dirname "$0")"; mkdir -p ai
HF=https://huggingface.co
get() { # file, address, sha256
  if ! echo "$3  $1" | sha256sum -c --status 2>/dev/null; then
    curl -fsSL --retry 6 --retry-delay 8 --retry-all-errors -o "$1.part" "$2"; echo "$3  $1.part" | sha256sum -c --quiet; mv "$1.part" "$1"; echo "got $1"
  fi
}
# NVIDIA stt_ar_fastconformer_hybrid_large_pc_v1.0, CC-BY-4.0, converted to ONNX int8
S=$HF/vladadu/stt-ar-fastconformer-sherpa-onnx/resolve/d5c6da24c02108937bb393f907f5d5bf04777381
get ai/encoder.int8.onnx "$S/encoder.int8.onnx" fc3315c9b0fc17d066bd00cb50f927ae9a2c1375c237c79b0362747131dd5440
get ai/decoder.int8.onnx "$S/decoder.int8.onnx" 396ec592952edb3cd129cda92c9e71ec5c47b51cb1e6cd9f631accc9a608789f
get ai/joiner.int8.onnx "$S/joiner.int8.onnx" 0dd981f261e96cd111626a64e558f8978714c3244109674ba4604d4162b7deea
get ai/tokens.txt "$S/tokens.txt" b5d39b52143723e71d997ed5dd8a68aa5facbd0a7c84a47669f83b0033d33164
# Silero VAD, MIT
get ai/silero_vad.onnx https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/silero_vad.onnx 9e2449e1087496d8d4caba907f23e0bd3f78d91fa552479bb9c23ac09cbb1fd6
# PaddleOCR PP-OCRv5, Apache-2.0
get ai/det.onnx "$HF/PaddlePaddle/PP-OCRv5_mobile_det_onnx/resolve/e6f4fa85f00e168c862bc462aebca69eef9b3d3d/inference.onnx" a431985659dc921974177a95adcfbb90fd9e51989a5e04d70d0b75f597b6e61d
R=$HF/PaddlePaddle/en_PP-OCRv5_mobile_rec_onnx/resolve/3fafbc3b5dcf93dd72add9f48368be8a3a2cd33b
get ai/rec.onnx "$R/inference.onnx" b5f833dfc5d0eb71da397b4efa06ebeee9b431b690a47d6af40d77d8eabc557f
get ai/rec.yml "$R/inference.yml" 27e91d0582f40168aa218303c76e184bc78fa7a5d105aad0cfbad8458b441067

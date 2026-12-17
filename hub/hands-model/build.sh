#!/bin/bash

set -eu

here="$(cd "$(dirname "$0")" && pwd)"
version=0.10.21
wheel="${1:-}"
detector_sum=1b14e9422c6ad006cde6581a46c8b90dd573c07ab7f3934b5589e7cea3f89a54
landmarks_sum=11c272b891e1a99ab034208e23937a8008388cf11ed2a9d776ed3d01d0ba00e3
stamp="2025-01-01 00:00:00"

work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT

if [ -z "$wheel" ]; then
  pip download "mediapipe==$version" --no-deps --python-version 3.12 --only-binary=:all: --platform manylinux_2_28_x86_64 --dest "$work/wheel"
  wheel=$(ls "$work"/wheel/mediapipe-"$version"-*.whl)
fi

mkdir "$work/parts" "$work/task"
unzip -q "$wheel" mediapipe/modules/palm_detection/palm_detection_full.tflite mediapipe/modules/hand_landmark/hand_landmark_full.tflite -d "$work/parts"
cp "$work/parts/mediapipe/modules/palm_detection/palm_detection_full.tflite" "$work/task/hand_detector.tflite"
cp "$work/parts/mediapipe/modules/hand_landmark/hand_landmark_full.tflite" "$work/task/hand_landmarks_detector.tflite"

sum_of() {
  sha256sum "$1" | cut -d ' ' -f 1
}

if [ "$(sum_of "$work/task/hand_detector.tflite")" != "$detector_sum" ] || [ "$(sum_of "$work/task/hand_landmarks_detector.tflite")" != "$landmarks_sum" ]; then
  echo "Stopped: the two model files in that package aren't the ones this folder was made from, so nothing was written." >&2
  exit 1
fi

chmod 644 "$work/task/hand_detector.tflite" "$work/task/hand_landmarks_detector.tflite"
TZ=UTC touch -d "$stamp" "$work/task/hand_detector.tflite" "$work/task/hand_landmarks_detector.tflite"
(cd "$work/task" && TZ=UTC zip -q -0 -X hand_landmarker.task hand_detector.tflite hand_landmarks_detector.tflite)

if [ -f "$here/SHA256SUMS" ] && [ "$(sum_of "$work/task/hand_landmarker.task")  hand_landmarker.task" != "$(grep ' hand_landmarker.task$' "$here/SHA256SUMS")" ]; then
  echo "Stopped: the file this made isn't the one SHA256SUMS lists, so nothing was written." >&2
  exit 1
fi

cp "$work/task/hand_landmarker.task" "$here/hand_landmarker.task"
echo "Made hub/hands-model/hand_landmarker.task: $(sum_of "$here/hand_landmarker.task")"

# The hand model

`hand_landmarker.task` is what the camera page (`hub/hands.html`) uses to find the 21 points of a hand in a picture. It runs in the browser, on the device holding the camera. The hub serves it as a plain file from `/hands-model/hand_landmarker.task`; nothing is fetched from anywhere else.

## What it is

Two of Google's MediaPipe models, zipped together with no compression, which is the shape MediaPipe's hand landmarker expects:

| File inside | Where it comes from in the package | SHA-256 |
| --- | --- | --- |
| `hand_detector.tflite` | `mediapipe/modules/palm_detection/palm_detection_full.tflite` | `1b14e9422c6ad006cde6581a46c8b90dd573c07ab7f3934b5589e7cea3f89a54` |
| `hand_landmarks_detector.tflite` | `mediapipe/modules/hand_landmark/hand_landmark_full.tflite` | `11c272b891e1a99ab034208e23937a8008388cf11ed2a9d776ed3d01d0ba00e3` |

Both were taken unchanged from the Python package `mediapipe` 0.10.21 on PyPI (the wheel `mediapipe-0.10.21-cp312-cp312-manylinux_2_28_x86_64.whl`, SHA-256 `956eb1ebc275c629e61b085b2cab89c3a5b9e93bad1bb107348d98dafb5a4bb5`).

`hand_landmarker.task` is 7,819,037 bytes, SHA-256 `e4225df4c418ef70ffada5b92ccbd87008c9e5014a16f44eec8b476b6cd2282f`. `SHA256SUMS` lists all three hashes, and a hub test (`hub/hands-model.test.js`) checks the committed file against it.

## Making it again

```
bash hub/hands-model/build.sh
```

That downloads the wheel with `pip`, takes the two files out, refuses to go on if either hash is different, sets both files' dates to 1 January 2025 so the zip comes out byte for byte the same every time, and refuses to write a file whose hash isn't the one in `SHA256SUMS`. With a wheel already downloaded, pass its path: `bash hub/hands-model/build.sh path/to/the.whl`. It needs `pip`, `unzip`, `zip` and `sha256sum`.

## The licence

`LICENSE` here is the licence file from that wheel: the Apache License 2.0, with one third-party notice at the end. The wheel's own metadata says `License: Apache 2.0`.

What was checked and what wasn't:

- Checked: the wheel's metadata and its licence file both say Apache 2.0, and the two model files ship inside that wheel.
- Checked: the wheel holds no separate licence, notice or model card for the two model files, and the files themselves carry no licence text.
- Not checked: Google publishes model cards for these models on its own site. They couldn't be read when this folder was made, so whether they add any terms of their own hasn't been confirmed here.

`README.md`, `build.sh`, `SHA256SUMS` and `LICENSE` sit in a folder the hub serves, so a signed-in or signed-out browser on the home network can read them. They hold nothing private.

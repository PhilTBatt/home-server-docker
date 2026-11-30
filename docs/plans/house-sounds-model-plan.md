# A sound model for house sounds: the plan (not built)

Written on 30 Nov 2026 for patch 152. **Plan only**: patch 152 built the plumbing (ears labels, Jarvis carries them, the hub keeps them; record 0169) with one model-free detector, `EARS_SOUNDS=beeps`, which hears beeping and nothing else. Recognising the doorbell, knocking, an alarm or a dog needs a sound model, and a model needs your yes (your answer of 30 Nov). Nothing here is built or tried. The facts below are from the pages linked, read on 30 Nov 2026; where I'm guessing, it says so.

## What the model would do
Inside ears, only while it's unmuted and listening for the wake word (the same rule as now): every half second, take the last second of the room's sound, work out its features, run the model, and map its scores for a few classes to the five labels (for example AudioSet's "Doorbell" and "Ding-dong" to `doorbell`, "Knock" to `knocking`, "Smoke detector, smoke alarm" and "Fire alarm" to `alarm`, "Bark" to `dog`, "Beep, bleep" to `beeping`), with a threshold per label. Only the label leaves ears, exactly as now: Jarvis, the hub, the events kind and `get_house_sounds` don't change.

It would be a third value for `EARS_SOUNDS` (say `model`), off by default, with the model downloaded while ears's image builds, from a fixed address, checked by size and SHA-256 and never in this repo, as Silero's and the voice ID model are.

## The candidates

### 1. YAMNet, as ONNX (my pick)
- **What it is:** Google's audio event classifier, trained on AudioSet: [521 classes, about 3.7M weights and about 69.2M multiplies per 0.96 s of sound](https://github.com/tensorflow/models/blob/master/research/audioset/yamnet/README.md). Input is 16 kHz mono, as ears already records.
- **Licence:** the code and weights are under Apache 2.0, and the class names under CC BY-SA 4.0, per [the ONNX conversion's page](https://huggingface.co/audiojs/yamnet). That page says the weights come from Google's `yamnet.h5`.
- **Package:** none new. Ears already has `onnxruntime-node` (record 0042) for Silero and voice ID. The ONNX file on that page is `yamnet.fp16.onnx`, 7.5 MB (the float32 export is 14.9 MB).
- **Features:** 96 frames by 64 log-mel bands (25 ms window, 10 ms hop, 125 to 7500 Hz). Ears has `fbank.ts` for voice ID, but YAMNet's mel spectrogram is its own, so ears would need a second small TypeScript feature function, tested against the reference numbers, as `fbank.ts` was.
- **Memory:** my guess is 30 to 80 MB more for ears with the model loaded (a 15 MB float32 graph plus onnxruntime's working memory). Not measured: it should be measured in the lab before you say yes, against your 8 GB.
- **Maintenance:** the model is fixed (2019); it doesn't need updates. The ONNX conversion is one person's export, so I'd check its file against a conversion we run ourselves, or do our own once in the lab.
- **Case against:** it's older and less accurate than the newer models below, and AudioSet's household classes (doorbell, smoke alarm) aren't its strongest.

### 2. CED-Tiny
- **What it is:** a small transformer from the CED family: [5.5M parameters, 48.1 mAP on AudioSet's full set](https://huggingface.co/mispeech/ced-tiny), 16 kHz input with 64 mel bins.
- **Licence:** the model card says Apache 2.0, but [the training code's repository](https://github.com/richermans/ced) is GPL-3.0. Only the weights would be used, but the mixed licences need a closer look before a yes.
- **Package:** none new if run with `onnxruntime-node`. [sherpa-onnx's ONNX export](https://huggingface.co/k2-fsa/sherpa-onnx-ced-tiny-audio-tagging-2024-04-19/tree/main) is 22.3 MB, or 6.13 MB as int8; that page didn't show a licence.
- **Memory:** a guess of 50 to 120 MB loaded. Not measured.
- **Case against:** a transformer costs more CPU per second than YAMNet on the server's laptop chip; the licence question.

### 3. EfficientAT (MobileNet, mn04 or mn05)
- **What it is:** [small CNNs distilled from transformers](https://github.com/fschmid56/EfficientAT): mn04 has 0.98M parameters and 43.2 mAP, mn05 1.43M and 44.3 mAP.
- **Licence:** I couldn't confirm it from the page I read.
- **Package:** PyTorch only: there's no ONNX file, so we'd export one ourselves in the lab.
- **Case against:** the export is our own work to check; licence unconfirmed.

### Not chosen
- **`sherpa-onnx-node`**: [its audio tagging API](https://k2-fsa.github.io/sherpa/onnx/javascript-api/examples/api_audio_tagging.html) would run CED for us, but it's a new native package in ears, which already has a runtime that can load the same files.
- **Large models (PANNs CNN14, CED-Base, AST):** tens of millions of parameters or more; too heavy for an 8 GB laptop that's always listening.
- **Training our own:** needs recordings of the house, which ears must never keep.

## What would change
- `ears/src/sounds.ts`: a model labeller beside the beep labeller, behind `EARS_SOUNDS=model`, loaded once at start like Silero; one that won't load stops ears, saying how to go back.
- `ears/src/fetch-model.ts`: the model's address, size and SHA-256.
- Tests: the feature function against reference numbers, the label mapping, and the labeller with a fake model.
- A record for the model, with its licence, memory measured in the lab, and the classes mapped.

## For your yes
1. Which model: YAMNet (my pick: smallest, Apache 2.0, nothing new to install), CED-Tiny, or none yet?
2. Try it in the lab first (patch 130's), with the memory measured there?

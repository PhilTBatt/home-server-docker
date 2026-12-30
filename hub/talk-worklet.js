class TalkRecorder extends AudioWorkletProcessor {
  live = true;

  constructor() {
    super();
    this.port.onmessage = () => {
      this.live = false;
    };
  }

  process(inputs) {
    const sound = inputs[0]?.[0];
    if (sound !== undefined) this.port.postMessage(sound.slice(0));
    return this.live;
  }
}

registerProcessor("talk-recorder", TalkRecorder);

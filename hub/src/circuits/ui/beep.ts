export type Beeper = { sound(on: boolean): void; close(): void };

export function createBeeper(): Beeper | null {
  const Make = typeof AudioContext === "function" ? AudioContext : null;
  if (Make === null) return null;
  let context: AudioContext | null = null;
  let gain: GainNode | null = null;
  try {
    context = new Make();
    const tone = context.createOscillator();
    gain = context.createGain();
    tone.type = "square";
    tone.frequency.value = 2300;
    gain.gain.value = 0;
    tone.connect(gain);
    gain.connect(context.destination);
    tone.start();
    void context.resume();
  } catch {
    return null;
  }
  const made = context;
  const level = gain;
  return {
    sound(on) {
      level.gain.setTargetAtTime(on ? 0.025 : 0, made.currentTime, 0.01);
    },
    close() {
      void made.close();
    },
  };
}

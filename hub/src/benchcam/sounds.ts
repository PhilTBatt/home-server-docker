const loud = 0.05;
const notes: readonly { hertz: number; at: number; long: number }[] = [
  { hertz: 880, at: 0, long: 0.09 },
  { hertz: 1318, at: 0.09, long: 0.16 },
];

export function createSounds() {
  let made: AudioContext | null = null;
  const context = (): AudioContext => {
    made ??= new AudioContext();
    void made.resume().catch(() => undefined);
    return made;
  };
  return {
    context,
    ready(): void {
      if (typeof AudioContext === "function") context();
    },
    tick(): void {
      if (typeof AudioContext !== "function") return;
      try {
        const sound = context();
        for (const note of notes) {
          const tone = sound.createOscillator();
          const level = sound.createGain();
          const from = sound.currentTime + note.at;
          tone.type = "sine";
          tone.frequency.value = note.hertz;
          level.gain.setValueAtTime(0, from);
          level.gain.linearRampToValueAtTime(loud, from + 0.015);
          level.gain.exponentialRampToValueAtTime(0.0008, from + note.long);
          tone.connect(level);
          level.connect(sound.destination);
          tone.start(from);
          tone.stop(from + note.long + 0.02);
        }
      } catch {
        return;
      }
    },
  };
}

export type Sounds = ReturnType<typeof createSounds>;

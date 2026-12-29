export type Turned = { yaw: number; pitch: number; zoom: number };
export type TurnView<Cam> = { read: () => Cam; write: (cam: Cam) => void; turned: (cam: Cam, by: Turned) => Cam };
type Turns = { nunchukTurns: <Cam>(view: TurnView<Cam>) => () => void };

export function turnWithNunchuk<Cam>(view: TurnView<Cam>, load: () => Promise<Turns> = () => import(new URL("nunchuk-turn.js", document.baseURI).href) as Promise<Turns>): () => void {
  if (typeof navigator === "undefined" || typeof navigator.getGamepads !== "function") return () => undefined;
  let stop: (() => void) | null = null;
  let over = false;
  const look = (): void => {
    if (over || stop !== null || ![...navigator.getGamepads()].some((pad) => pad !== null && /nunchuk/i.test(pad.id))) return;
    stop = () => undefined;
    void load().then((file) => {
      stop = file.nunchukTurns(view);
      if (over) stop();
    }, () => (stop = null));
  };
  window.addEventListener("gamepadconnected", look);
  look();
  return () => {
    over = true;
    window.removeEventListener("gamepadconnected", look);
    stop?.();
  };
}

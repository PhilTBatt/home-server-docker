import { jointName } from "../names.js";
import { useEffect, useRef, useState } from "preact/hooks";
import { asideWords } from "../../../load-line.js";
import { sentence, type DriveNow, type Hub, type Reply } from "../api.js";
import { cantDrive, choicesFor, controlNames, controlsFor, type Control, type Controls } from "../controls.js";
import { motorJoints, type Robot } from "../model.js";
import { Choice, Note, Panel, type Say } from "./bits.js";
import { Sheet } from "./sheet.js";

export const drivePollMs = 2000;
export const waitSaved = "It saves a moment after your last change, and then this button works.";
export const newSaved = "This robot is new, so it saves on its first change. Then this button works.";
export const drivenWords = "The left stick drives and steers a robot with wheels or legs. A puts it back where it started. B or Y leaves, and it ends by itself after three minutes with nothing pressed. While it's going, the controller's other buttons keep their usual jobs.";

export const olderWords = "You've changed this robot since. The TV has it as it was: press Start it again to drive it as it is now.";

export const turnable = (control: Control): boolean => control.to !== "none" && control.to !== "walk";

export function controlWords(control: Control): string {
  return control.flip && turnable(control) ? `${controlNames[control.to]}, the other way round` : controlNames[control.to];
}

export function nowWords(now: DriveNow | null, robotId: string | null): string | null {
  if (now === null || now.driving === null) return null;
  return `${now.driving.robot === robotId ? "It's" : `${now.driving.name} is`} on the TV now. ${now.padSay}`;
}

export type DriveProps = { robot: Robot; robotId: string | null; dirty: boolean; hub: Hub; onClose: () => void; say: Say };

export function DriveSheet({ robot, robotId, dirty, hub, onClose, say }: DriveProps) {
  const [kept, setKept] = useState<Controls | null>(null);
  const [now, setNow] = useState<DriveNow | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [told, setTold] = useState<{ words: string; bad: boolean } | null>(null);
  const [unread, setUnread] = useState<string | null>(null);
  const [aside, setAside] = useState("");
  const [known, setKnown] = useState<boolean | string>(robotId === null);
  const live = useRef(true);
  const read = useRef<boolean>(false);
  const controls = controlsFor(robot, kept);
  const joints = motorJoints(robot);
  const cant = known === true ? cantDrive(robot, controls) : null;
  const going = now !== null && now.driving !== null;
  const mine = going && now.driving?.robot === robotId;

  const tell = (words: string, bad: boolean): void => {
    setTold({ words, bad });
    say(words, bad);
  };
  const look = async (): Promise<void> => {
    const got = await hub.driveNow();
    if (!live.current) return;
    setNow(got.ok ? got.value : null);
    setUnread(got.ok ? null : `Couldn't read what's on the TV. ${sentence(got.words)}`);
  };
  const readKept = async (): Promise<void> => {
    if (robotId === null || read.current) return;
    const got = await hub.controls(robotId);
    if (!live.current || read.current) return;
    if (got.ok) {
      read.current = true;
      setKept(got.value.controls);
      setAside(asideWords(got.value, "what your robots' sticks do", "robots-controls.json", "any you'd changed before then are back to how they start"));
    }
    setKnown(got.ok ? true : `Couldn't read what you'd set here, so it can't be changed just now. ${sentence(got.words)}`);
  };
  useEffect(() => {
    void look();
    void readKept();
    const timer = window.setInterval(() => (document.hidden ? undefined : void look().then(readKept)), drivePollMs);
    return () => {
      live.current = false;
      window.clearInterval(timer);
    };
  }, []);

  const act = async <T,>(work: () => Promise<Reply<T>>, then: (value: T) => void): Promise<void> => {
    if (busy) return;
    setBusy(true);
    const got = await work();
    if (!live.current) return;
    setBusy(false);
    if (got.ok) then(got.value);
    else tell(sentence(got.words), true);
  };
  const start = (): Promise<void> => act(() => hub.driveOn(robotId as string), (next) => (setNow(next), next.driving === null ? tell(next.say, true) : setTold(null)));
  const stop = (): Promise<void> => act(() => hub.driveStop(), (next) => (setNow(next), tell("Stopped. The controller's buttons do their usual jobs again.", false)));
  const put = (next: Controls | null): void => {
    const before = kept;
    setKept(next);
    void hub.setControls(robotId as string, next).then((got) => {
      if (!live.current) return;
      if (got.ok) return setKept(got.value.controls);
      setKept(before);
      tell(sentence(got.words), true);
    });
  };
  const change = (id: string, to: Partial<Control>): void => put({ ...controls, [id]: { ...(controls[id] as Control), ...to } });
  const nowSaid = nowWords(now, robotId);

  return (
    <Sheet title="Drive it on the TV" onClose={onClose} full>
      <Panel title="On the TV">
        {cant !== null ? <Note tone="warn">{cant}</Note> : null}
        {cant === null && (robotId === null || dirty) ? <Note>{dirty ? waitSaved : newSaved}</Note> : null}
        <div class="rb-row rb-wrap">
          <button type="button" class={`rb-pill${mine ? "" : " rb-main"}`} disabled={cant !== null || robotId === null || dirty || busy} onClick={() => void start()}>
            {mine ? "Start it again" : going ? "Drive this one instead" : "Drive it on the TV"}
          </button>
          {going ? (
            <button type="button" class="rb-pill" disabled={busy} onClick={() => void stop()}>
              Stop driving
            </button>
          ) : null}
        </div>
        {told !== null && (told.bad || !going) ? <Note tone={told.bad ? "warn" : "plain"}>{told.words}</Note> : null}
        {unread !== null ? <Note tone="warn">{unread}</Note> : null}
        {mine && now?.older === true && !dirty ? <Note tone="warn">{olderWords}</Note> : null}
        <div role="status">{nowSaid !== null ? <Note>{nowSaid}</Note> : now !== null && cant === null ? <Note>{now.padSay}</Note> : null}</div>
        <Note>{drivenWords}</Note>
      </Panel>
      {joints.length > 0 ? (
        <Panel title="What moves what">
          <Note tone={typeof known === "string" ? "warn" : "plain"}>{typeof known === "string" ? known : !known ? "Reading what you've set…" : robotId === null ? "You can change these once it's saved." : "Tap a motor to change what moves it. A change works straight away, even while you're driving."}</Note>
          {aside !== "" && kept === null ? <Note tone="warn">{aside}</Note> : null}
          <div class="rb-lines">
            {joints.map((joint) => {
              const control = controls[joint.id] as Control;
              const on = picked === joint.id && robotId !== null && known === true;
              return (
                <div>
                  <button type="button" class={`rb-line${on ? " rb-on" : ""}`} aria-expanded={on ? "true" : "false"} disabled={robotId === null || known !== true} data-motor={joint.id} onClick={() => setPicked(on ? null : joint.id)}>
                    <span class="rb-line-name">{jointName(robot, joint.id)}</span>
                    <span class="rb-facts">{known === true ? controlWords(control) : "Not known yet"}</span>
                  </button>
                  {on ? (
                    <div class="rb-stick-set">
                      <Choice label={`What moves ${jointName(robot, joint.id)}`} value={control.to} options={choicesFor(robot, joint).map((id) => ({ id, name: controlNames[id] }))} onPick={(to) => change(joint.id, { to })} />
                      {turnable(control) ? (
                        <label class="rb-tick">
                          <input type="checkbox" checked={control.flip} onChange={(event) => change(joint.id, { flip: (event.target as HTMLInputElement).checked })} />
                          <span>The other way round</span>
                        </label>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
          {kept !== null ? (
            <div class="rb-row">
              <button type="button" class="rb-pill" onClick={() => put(null)}>
                Put them back
              </button>
            </div>
          ) : null}
        </Panel>
      ) : null}
    </Sheet>
  );
}

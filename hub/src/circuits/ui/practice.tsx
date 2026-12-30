import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { trapTab, useFocusReturn } from "../../studio/sheet.js";
import { loginDoor, type Ask } from "../api.js";
import type { Board } from "../model.js";
import { around, awayWords, boardNow, boardShapes, createLooker, createPracticeHub, fitted, followed, lettering, newsOf, pieceShapes, plasticOf, practiceCircuit, practiceFrom, practiceGuide, practiceHash, readFits, slips, takenOut, targetOf, waysWrong, type Eye, type Fit, type Hues, type Lettering, type Looked, type News, type OpenWalk, type Practice, type PracticeStep, type Refusal, type Shape, type Slip } from "../practice.js";
import { screenTip } from "../../benchcam/prop.js";
import { boardSummary } from "../words.js";
import { useBack } from "./back.js";
import { bandHues, ledHues, wireHues } from "./part-shapes.js";

export const hues: Hues = { wires: wireHues, leds: ledHues, bands: bandHues };
export const slipWords: Readonly<Record<Slip, string>> = { hole: "One hole out", colour: "The wrong colour", place: "In the wrong place", rail: "On the wrong rail" };
export const newsWords: Readonly<Record<News, string>> = {
  "nothing-to-fit": "Nothing to fit on this step. Do what Jarvis says, then say next step.",
  waiting: "Not fitted yet.",
  lit: "The power's in and the LED's lit.",
  dark: "The power's in, but the LED isn't lit. Something's missing or in the wrong hole.",
  right: "In the right holes.",
  hole: "In, but one hole out.",
  colour: "In, but the wrong colour.",
  place: "In the wrong place.",
  rail: "On the wrong rail.",
};
export const checkingWords = "Give your phone a second or two to check it. If he says he can't tell, tap Done on the phone.";
export const caughtWords = "He shouldn't tick that.";
export const goOnWords = "Press N, or say next step, to go on.";
export const eyeWords: Readonly<Record<Eye, string>> = { off: "Your phone's camera isn't on yet.", finding: "Your phone's looking for the board.", on: "Your phone can see the board.", lost: "Your phone's lost the board. Point it back at this screen.", "switched-off": "The bench camera is switched off, so nothing's watching. To turn it on: More on your phone, Switches and settings, then Switches." };

export function newsSaid(news: News, eye: Eye | null): string {
  const watched = eye !== "switched-off";
  if (news === "right") return `${newsWords.right} ${watched ? checkingWords : goOnWords}`;
  return watched && slips.some((how) => how === news) ? `${newsWords[news]} ${caughtWords}` : newsWords[news];
}

export const phoneTip = "On your phone, open the hub, then Workshop, Studios, Circuits. Tap For real, then Practice board, then Watch with this phone.";
export const watchAddress = "benchcam.html?from=studio#starter=practice";
const keepKey = "cs-practice";
const everyMs = 500;

type Stage = { on: "asking" } | { on: "ready" } | { on: "other"; walk: OpenWalk } | { on: "stuck"; why: Refusal } | { on: "going"; practice: Practice; walk: OpenWalk };

function keptFits(): Fit[] {
  try {
    return readFits(JSON.parse(sessionStorage.getItem(keepKey) ?? "[]"));
  } catch {
    return [];
  }
}

function keepFits(fits: readonly Fit[]): void {
  try {
    sessionStorage.setItem(keepKey, JSON.stringify(fits));
  } catch {
    return;
  }
}

function Drawn({ shapes }: { shapes: readonly Shape[] }) {
  return (
    <>
      {shapes.map((shape) =>
        shape.what === "disc" ? (
          <circle cx={shape.x} cy={shape.y} r={shape.r} fill={shape.fill} />
        ) : shape.what === "area" ? (
          <polygon points={shape.points.map((point) => `${point.x},${point.y}`).join(" ")} fill={shape.fill} />
        ) : (
          <polyline points={shape.points.map((point) => `${point.x},${point.y}`).join(" ")} fill="none" stroke={shape.fill} stroke-width={shape.wide} stroke-linecap="round" stroke-linejoin="round" />
        ),
      )}
    </>
  );
}

function Letters({ words }: { words: readonly Lettering[] }) {
  return (
    <g font-family="sans-serif" font-weight="600" text-anchor="middle">
      {words.map((word) => (
        <text x={word.x} y={word.y + word.size * 0.36} font-size={word.size} fill={word.fill}>
          {word.text}
        </text>
      ))}
    </g>
  );
}

export function PracticeDrawing({ steps, fits, board = "half" }: { steps: readonly PracticeStep[]; fits: readonly Fit[]; board?: Board }) {
  const now = boardNow(steps, fits);
  const plastic = plasticOf(board);
  const still = useMemo(() => ({ shapes: boardShapes(board), words: lettering(board) }), [board]);
  return (
    <svg class="cs-pr-board" viewBox={`${plastic.x - around} ${plastic.y - around} ${plastic.width + 2 * around} ${plastic.height + 2 * around}`} preserveAspectRatio="xMidYMin meet" role="img" aria-label={boardSummary(now.circuit)}>
      <Drawn shapes={still.shapes} />
      <Letters words={still.words} />
      <Drawn shapes={pieceShapes(now, hues)} />
    </svg>
  );
}

function Key({ name }: { name: string }) {
  return (
    <kbd class="cs-pr-key" aria-hidden="true">
      {name}
    </kbd>
  );
}

export function PracticeBoard({ onClose, ask }: { onClose: () => void; ask?: Ask }) {
  const hub = useMemo(() => createPracticeHub(ask), []);
  const root = useRef<HTMLElement>(null);
  const [stage, setStage] = useState<Stage>({ on: "asking" });
  const [fits, setFits] = useState<Fit[]>(keptFits);
  const [eye, setEye] = useState<Eye | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const now = useRef({ stage, fits, busy });
  now.current = { stage, fits, busy };
  const alive = useRef(true);
  const mine = useRef(false);
  const look = useMemo(() => createLooker(hub), []);
  useFocusReturn(".stu-title-button, .stu-door-top > h1");

  const arrived = async (walk: OpenWalk | null, fresh = false): Promise<void> => {
    if (walk === null) return setStage({ on: "ready" });
    if (walk.guide !== practiceGuide) return setStage({ on: "other", walk });
    const before = now.current.stage;
    if (!fresh && before.on === "going" && before.walk.key === walk.key) return;
    const steps = await hub.steps();
    if (!alive.current) return;
    if (!steps.ok) return failed(steps);
    const practice = practiceFrom(steps.value, walk);
    setNote(null);
    setFits((had) => followed(practice, fresh ? [] : had));
    setStage({ on: "going", practice, walk });
  };
  const failed = (why: Refusal): void => {
    if (why.away && now.current.stage.on === "going") return setNote(why.words);
    setStage({ on: "stuck", why });
  };
  const refused = (why: Refusal): void => {
    if (why.login || why.away) return failed(why);
    setNote(why.words);
  };
  const looked = async (seen: Looked): Promise<void> => {
    if (!alive.current || now.current.busy || seen.what === "still-refused") return;
    if (seen.what === "refused") return failed(seen.why);
    setEye(seen.eye);
    setNote((had) => (had === awayWords ? null : had));
    await arrived(seen.walk);
  };
  const during = async (work: () => Promise<void>): Promise<void> => {
    if (now.current.busy) return;
    now.current.busy = true;
    setBusy(true);
    await work();
    if (alive.current) setBusy(false);
  };
  const start = () =>
    void during(async () => {
      mine.current = true;
      const started = await hub.start();
      if (!alive.current) return;
      if (!started.ok) return refused(started);
      setNote(null);
      await arrived(started.value.open, true);
    });
  const next = () =>
    void during(async () => {
      const moved = await hub.next();
      if (!alive.current) return;
      if (!moved.ok) return refused(moved);
      await arrived(moved.value.open);
      if (alive.current && moved.value.held !== null) setNote(moved.value.held);
    });
  const leave = () => {
    if (document.fullscreenElement !== null && document.fullscreenElement !== undefined) void document.exitFullscreen().catch(() => undefined);
    if (now.current.stage.on === "going" && mine.current) void hub.close();
    if (mine.current) keepFits([]);
    onClose();
  };
  const full = () => {
    if (document.fullscreenElement !== null && document.fullscreenElement !== undefined) void document.exitFullscreen().catch(() => undefined);
    else void root.current?.requestFullscreen?.().catch(() => setNote("This browser won't go full screen. F11 often does it instead."));
  };
  useBack(true, leave);

  useEffect(() => {
    alive.current = true;
    let timer: number | null = null;
    const round = async () => {
      if (document.visibilityState === "visible" && !now.current.busy) await looked(await look());
      if (alive.current) timer = window.setTimeout(() => void round(), everyMs);
    };
    void round();
    root.current?.focus();
    return () => {
      alive.current = false;
      if (timer !== null) clearTimeout(timer);
    };
  }, []);
  useEffect(() => keepFits(fits), [fits]);

  const going = stage.on === "going" ? stage : null;
  const fit = (how: "right" | Slip) => {
    if (going === null) return;
    mine.current = true;
    setFits((had) => fitted(going.practice, had, how));
  };
  const act = useRef<Record<string, () => void>>({});
  act.current = going === null ? {} : { " ": () => fit("right"), Backspace: () => setFits(takenOut), Delete: () => setFits(takenOut), n: next, "1": () => fit("hole"), "2": () => fit("colour"), "3": () => fit("place"), "4": () => fit("rail") };
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      event.stopPropagation();
      if (event.key === "Escape") return leave();
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.key === "Tab" && root.current !== null) return trapTab(root.current, event);
      if (event.key === " " && document.activeElement instanceof HTMLButtonElement) return;
      const work = event.key.toLowerCase() === "f" ? full : act.current[event.key.length === 1 ? event.key.toLowerCase() : event.key];
      if (work === undefined || event.repeat) return;
      event.preventDefault();
      work();
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, []);
  const pressed = (work: () => void) => (event: MouseEvent) => {
    work();
    if (event.detail > 0) root.current?.focus();
  };

  const target = going === null ? null : targetOf(going.practice, fits);
  const wrong = going === null ? [] : waysWrong(going.practice, fits);
  const targetIn = target !== null && fits.some((one) => one.step === target.id && one.how !== "out");
  const mainWords = target === null ? "Fit it right" : target.kind === "power" ? "Plug in the USB lead" : targetIn ? "Put it right" : "Fit it right";
  const switchedOff = eye === "switched-off";
  const noted =
    note === null ? null : (
      <p class="cs-pr-says cs-pr-note" role="alert">
        {note}
      </p>
    );
  const address = typeof location === "undefined" ? "" : `${location.origin}${location.pathname}${practiceHash}`;
  return (
    <section ref={root} class="cs-pr" role="dialog" aria-modal="true" aria-label="Practice board" tabIndex={-1}>
      <div class="cs-pr-stage">
        <PracticeDrawing steps={going?.practice.steps ?? []} fits={going === null ? [] : fits} board={practiceCircuit().board} />
      </div>
      <div class="cs-pr-panel">
        <h2 class="cs-pr-title">Practice board</h2>
        <div class="cs-pr-phone">
          {stage.on === "stuck" ? (
            <>
              <p class="cs-pr-says">{stage.why.words}</p>
              {stage.why.login ? (
                <a class="cs-pr-big" href={loginDoor}>
                  Log in
                </a>
              ) : null}
            </>
          ) : (
            <>
              <p class="cs-pr-says">This phone is the camera, and the board goes on a bigger screen. On your laptop, open:</p>
              <p class="cs-pr-address">{address}</p>
              <p class="cs-pr-says">Press Start the practice there, then tap this.</p>
              <a class="cs-pr-big" href={watchAddress}>
                {switchedOff ? "Follow the steps on this phone" : "Watch with this phone"}
              </a>
              <p class="cs-pr-small">{switchedOff ? eyeWords["switched-off"] : screenTip}</p>
            </>
          )}
          <button type="button" class="cs-pr-way" onClick={() => onClose()}>
            Back to the studio
          </button>
        </div>
        <div class="cs-pr-keys">
          {going === null ? noted : null}
          {stage.on === "asking" ? <p class="cs-pr-says">Asking the hub…</p> : null}
          {stage.on === "stuck" ? (
            <>
              <p class="cs-pr-says" role="alert">
                {stage.why.words}
              </p>
              {stage.why.login ? (
                <a class="cs-pill" href={loginDoor}>
                  Log in
                </a>
              ) : null}
            </>
          ) : null}
          {stage.on === "other" ? (
            <>
              <p class="cs-pr-says">
                {stage.walk.title} is open, at step {stage.walk.step} of {stage.walk.of}. The practice would take its place.
              </p>
              <button type="button" class="cs-pr-big" disabled={busy} onClick={start}>
                Practise instead
              </button>
            </>
          ) : null}
          {stage.on === "ready" ? (
            <>
              <p class="cs-pr-says">This screen stands in for a real breadboard. Jarvis guides you{switchedOff ? "" : ", your phone watches"}, and you press a key to fit each piece: right, or wrong on purpose.</p>
              {switchedOff ? (
                <p class="cs-pr-small">{eyeWords["switched-off"]} You can still go through the steps with the keys.</p>
              ) : (
                <>
                  <ol class="cs-pr-list">
                    <li>Press Start the practice.</li>
                    <li>{phoneTip}</li>
                    <li>{screenTip}</li>
                  </ol>
                  <p class="cs-pr-small">Set this screen about half bright, with no lamp shining on it.</p>
                </>
              )}
              <button type="button" class="cs-pr-big" disabled={busy} onClick={start}>
                Start the practice
              </button>
            </>
          ) : null}
          {going !== null ? (
            <>
              <p class="cs-pr-step">
                {going.walk.apart ? "Before the first step" : `Step ${going.walk.step} of ${going.walk.of}`}
              </p>
              <progress class="cs-pr-bar" max={going.walk.of} value={going.walk.apart ? 0 : going.walk.step} aria-label="How far through"></progress>
              <p class="cs-pr-says" role="status">
                {newsSaid(newsOf(going.practice, fits), eye)}
              </p>
              {noted}
              <button type="button" class="cs-pr-big" disabled={target === null} onClick={pressed(() => fit("right"))}>
                {mainWords} <Key name="Space" />
              </button>
              <div class="cs-pr-ways" role="group" aria-label="Wrong on purpose">
                {slips.map((how, index) => (
                  <button type="button" class="cs-pr-way" disabled={!wrong.includes(how)} onClick={pressed(() => fit(how))}>
                    {slipWords[how]} <Key name={String(index + 1)} />
                  </button>
                ))}
              </div>
              <button type="button" class="cs-pr-way" disabled={!fits.some((one) => one.how !== "out")} onClick={pressed(() => setFits(takenOut))}>
                Take the last one out <Key name="Backspace" />
              </button>
              <button type="button" class="cs-pr-way" disabled={busy} onClick={pressed(next)}>
                Next step <Key name="N" />
              </button>
            </>
          ) : null}
        </div>
        <div class="cs-pr-foot">
          {eye !== null && going !== null ? <p class="cs-pr-small">{eyeWords[eye]}</p> : null}
          {eye === "off" && going !== null ? (
            <p class="cs-pr-says">
              {phoneTip} {screenTip}
            </p>
          ) : null}
          <div class="cs-pr-row">
            <button type="button" class="cs-pr-way" onClick={pressed(full)}>
              Full screen <Key name="F" />
            </button>
            {going !== null ? (
              <button type="button" class="cs-pr-way" disabled={busy} onClick={pressed(start)}>
                Start again
              </button>
            ) : null}
            <button type="button" class="cs-pr-way" onClick={leave}>
              Leave <Key name="Esc" />
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}

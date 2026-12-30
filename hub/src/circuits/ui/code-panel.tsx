import type { ComponentChildren, JSX } from "preact";
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { clockTime, codeBits, errorLine, friendlyError, keyEdit, keyRow, lineCount, placeOf, type Edit, type Serial } from "../code-edit.js";
import { cleanCode, codeRefused } from "../store.js";
import { whenPutAway } from "../../studio/leaving.js";
import { CloseIcon, DownIcon, PauseIcon, PlayIcon, RedoIcon, UndoIcon, UpIcon } from "./icons.js";
import { realNote } from "../real-pico.js";
import { RealPicoButton, useRealPico } from "./real-pico.js";
import type { RunController, RunSnapshot } from "./run-controller.js";

const lineTall = 22;
const padTop = 10;
const pushAfterMs = 450;
const historyMost = 30;
const sendMostChars = 512;
export const firmwareWords = "Loading the Pico's firmware (341 KB)…";
export const readsInput = (code: string): boolean => /\binput\s*\(|\bstdin\b/.test(code);
export const starterCode = 'from machine import Pin\nimport time\n\nled = Pin("LED", Pin.OUT)\nwhile True:\n    led.toggle()\n    time.sleep(0.5)\n';

const about: readonly string[] = [
  "This is a real RP2040 chip simulated on your phone, running real MicroPython v1.29.0. Pins, PWM, the ADC, I2C and light strips behave as the chip's own code makes them.",
  "No Wi-Fi: it is a plain Pico, not a Pico W. Anything that would talk to the hub from here is pretend.",
  "One core only: _thread can't start the second core. If the code tries, the Pico restarts.",
  "Play runs the circuit and this code together; Pause holds both, and Reset starts both again. If the code stops with an error, the circuit pauses where it was.",
  "The box under what it prints types to the running program over USB serial, one line at a time, as a terminal would: input(), sys.stdin and select.poll all see it.",
  "Time is the simulator's: on a slow phone a second of the Pico's time can take longer than a second, and the run bar says by how much.",
  "SPI, UART and the clock chip aren't wired to anything. Files written to its flash last until the page is reloaded.",
];

const printsKey = "cs-prints-open";

function printsOpenAtFirst(): boolean {
  try {
    return sessionStorage.getItem(printsKey) === "1";
  } catch {
    return false;
  }
}

function keepPrintsOpen(open: boolean): void {
  try {
    sessionStorage.setItem(printsKey, open ? "1" : "0");
  } catch {
    return;
  }
}

function Words({ text }: { text: string }) {
  return (
    <>
      {codeBits(text).map((bit) => (bit.code ? <code>{bit.text}</code> : bit.text))}
    </>
  );
}

export function Printed({ serial }: { serial: Serial }) {
  if (serial.lines.length === 0 && serial.marks.length === 0) return <span class="cs-serial-none">Nothing yet. print() shows up here.</span>;
  const rows: JSX.Element[] = [];
  const markAt = (index: number) => {
    for (const mark of serial.marks) if (mark.at === index) rows.push(<span class="cs-serial-mark">Run at {clockTime(mark.when)}</span>);
  };
  serial.lines.forEach((line, index) => {
    markAt(index);
    rows.push(<span>{line === "" ? " " : line}</span>);
  });
  markAt(serial.lines.length);
  return <>{rows}</>;
}

export function SendLine({ controller, snap, onFocused = () => undefined }: { controller: RunController; snap: RunSnapshot; onFocused?: (focused: boolean) => void }) {
  const [typed, setTyped] = useState("");
  const [sentLines, setSentLines] = useState<readonly string[]>([]);
  const [browsing, setBrowsing] = useState<number | null>(null);
  const [sendNote, setSendNote] = useState<string | null>(null);
  const status = snap.pico.status;
  const canSend = status === "running";
  const sendWhy = status === "loading" ? "Wait for the program to start." : snap.running && snap.pico.ranCode !== null ? "The program has finished. Tap Restart to run it again, then type to it here." : "Press Play to run the program, then type to it here.";
  const sendLine = () => {
    if (snap.pico.status !== "running") return;
    if (!controller.sendSerial(`${typed}\n`)) {
      setSendNote("Not sent: the program is still starting. Try again in a moment.");
      return;
    }
    setSentLines((before) => (before[before.length - 1] === typed || typed === "" ? before : [...before, typed].slice(-historyMost)));
    setSendNote(typed === "" ? "Sent an empty line." : `Sent: ${typed}`);
    setTyped("");
    setBrowsing(null);
  };
  const browse = (older: boolean) => {
    if (sentLines.length === 0) return;
    const at = older ? (browsing === null ? sentLines.length - 1 : Math.max(0, browsing - 1)) : browsing === null ? null : browsing + 1;
    if (at === null || at >= sentLines.length) {
      setBrowsing(null);
      setTyped("");
      return;
    }
    setBrowsing(at);
    setTyped(sentLines[at] ?? "");
  };
  return (
    <>
      <div class="cs-value-box">
        <input
          type="text"
          class="cs-number"
          aria-label="A line to send to the running program"
          aria-describedby={canSend ? undefined : "cs-send-why"}
          placeholder={canSend ? "Type a line, then Enter" : "Not running"}
          autocapitalize="off"
          autocomplete="off"
          autocorrect="off"
          spellcheck={false}
          enterkeyhint="send"
          maxLength={sendMostChars}
          disabled={!canSend}
          value={typed}
          onFocus={() => onFocused(true)}
          onBlur={() => onFocused(false)}
          onInput={(event) => {
            setTyped((event.target as HTMLInputElement).value.slice(0, sendMostChars));
            setBrowsing(null);
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.isComposing) {
              event.preventDefault();
              sendLine();
            } else if (event.key === "ArrowUp" || event.key === "ArrowDown") {
              event.preventDefault();
              browse(event.key === "ArrowUp");
            }
          }}
        />
        <button type="button" class="cs-pill" disabled={!canSend} onPointerDown={(event) => event.preventDefault()} onClick={sendLine}>
          Send
        </button>
      </div>
      {canSend ? (
        sendNote === null ? null : (
          <p class="cs-muted" role="status">
            {sendNote}
          </p>
        )
      ) : (
        <p id="cs-send-why" class="cs-muted">
          {sendWhy}
        </p>
      )}
    </>
  );
}

export function CodePanel(props: { code: string; onCode: (text: string) => void; controller: RunController; snap: RunSnapshot; canUndo: boolean; canRedo: boolean; onUndo: () => void; onRedo: () => void; typing: boolean; extra?: ComponentChildren }) {
  const { controller, snap } = props;
  const [text, setText] = useState(props.code);
  const [hushed, setHushed] = useState<string | null>(null);
  const [refused, setRefused] = useState<string | null>(null);
  const [printsOpen, setPrintsOpen] = useState(printsOpenAtFirst);
  const [flash, setFlash] = useState<number | null>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const serial = useRef<HTMLDivElement>(null);
  const pushed = useRef(props.code);
  const pending = useRef<number | null>(null);
  const latest = useRef(text);
  latest.current = text;
  const caret = useRef<{ start: number; end: number } | null>(null);
  const stuck = useRef(true);
  const [sendFocus, setSendFocus] = useState(false);
  const real = useRealPico(text);

  const push = () => {
    if (pending.current !== null) clearTimeout(pending.current);
    pending.current = null;
    const clean = cleanCode(latest.current);
    if (clean === pushed.current) return;
    pushed.current = clean;
    props.onCode(clean);
  };
  useEffect(() => whenPutAway(push), []);
  const change = (next: string, place: { start: number; end: number } | null = null) => {
    const element = area.current;
    const no = codeRefused(latest.current, next, element?.selectionEnd);
    setRefused(no?.words ?? null);
    if (no !== null) {
      if (element === null || element.value === latest.current) return;
      element.value = latest.current;
      element.setSelectionRange(no.at, no.at);
      return;
    }
    caret.current = place;
    setText(next);
    latest.current = next;
    if (pending.current !== null) clearTimeout(pending.current);
    pending.current = window.setTimeout(push, pushAfterMs);
  };
  const showLineAt = (line: number, room: number) => {
    const box = scroller.current;
    if (box === null) return;
    const y = padTop + (line - 1) * lineTall;
    if (y - room < box.scrollTop) box.scrollTop = Math.max(0, y - room);
    else if (y + lineTall + room > box.scrollTop + box.clientHeight) box.scrollTop = y + lineTall + room - box.clientHeight;
  };
  const keepCaret = () => {
    const element = area.current;
    if (element === null || document.activeElement !== element) return;
    showLineAt(placeOf(element.value, element.selectionEnd).line, lineTall);
  };
  const goToLine = (line: number) => {
    const element = area.current;
    const box = scroller.current;
    if (element === null || box === null) return;
    const lines = element.value.split("\n");
    const at = Math.min(lines.length, Math.max(1, line));
    let offset = 0;
    for (let index = 0; index < at - 1; index += 1) offset += (lines[index] ?? "").length + 1;
    const lead = /^[ \t]*/.exec(lines[at - 1] ?? "")?.[0].length ?? 0;
    element.setSelectionRange(offset + lead, offset + lead);
    box.scrollTop = Math.max(0, padTop + (at - 1) * lineTall - box.clientHeight / 3);
    setFlash(at);
  };
  useEffect(() => {
    if (props.code !== pushed.current) {
      pushed.current = props.code;
      setText(props.code);
    }
  });
  useEffect(
    () => () => {
      push();
    },
    [],
  );
  useEffect(() => {
    const port = window.visualViewport;
    if (port === null || port === undefined) return;
    let frame = 0;
    const later = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        frame = requestAnimationFrame(keepCaret);
      });
    };
    port.addEventListener("resize", later);
    port.addEventListener("scroll", later);
    return () => {
      cancelAnimationFrame(frame);
      port.removeEventListener("resize", later);
      port.removeEventListener("scroll", later);
    };
  }, []);
  useLayoutEffect(() => {
    keepCaret();
  }, [props.typing]);
  useLayoutEffect(() => {
    const element = area.current;
    if (element === null) return;
    element.style.height = `${lineCount(text) * lineTall + padTop * 2}px`;
    const place = caret.current;
    if (place !== null) {
      element.setSelectionRange(place.start, place.end);
      caret.current = null;
      showLineAt(placeOf(text, place.end).line, lineTall);
    }
  }, [text]);
  useLayoutEffect(() => {
    const box = serial.current;
    if (box !== null && stuck.current) box.scrollTop = box.scrollHeight;
  }, [snap.pico.serial, printsOpen, real.serial.lines.length, real.showing]);
  const look = snap.look;
  useLayoutEffect(() => {
    if (look === null) return;
    goToLine(look.line);
    setHushed(null);
    setRefused(null);
    controller.looked();
  }, [look?.at]);
  const stopped = real.showing ? real.error : snap.pico.error;
  const errorAt = stopped === null ? null : stopped.line;
  useLayoutEffect(() => {
    if (errorAt !== null && snap.look === null) showLineAt(errorAt, lineTall * 2);
  }, [errorAt, stopped?.message]);
  useEffect(() => {
    if (flash === null) return;
    const done = window.setTimeout(() => setFlash(null), 1600);
    return () => clearTimeout(done);
  }, [flash]);

  const edit = (key: string) => {
    const element = area.current;
    if (element === null) return;
    const before: Edit = { text: element.value, start: element.selectionStart, end: element.selectionEnd };
    const after = keyEdit(before, key);
    change(after.text, { start: after.start, end: after.end });
  };
  const history = (undo: boolean) => {
    push();
    if (undo) props.onUndo();
    else props.onRedo();
  };
  const foldPrints = (open: boolean) => {
    setPrintsOpen(open);
    keepPrintsOpen(open);
    stuck.current = true;
  };

  const error = snap.pico.error;
  const ran = real.showing ? real.sent : snap.pico.ranCode;
  const errorKey = stopped === null ? (real.showing && real.words.bad ? real.words.says : null) : `${stopped.line}:${stopped.message}`;
  const status = snap.pico.status;
  const failed = status === "failed";
  const same = snap.pico.ranCode !== null && cleanCode(text) === snap.pico.ranCode;
  const asRan = ran !== null && cleanCode(text) === ran;
  const badLine = asRan ? errorLine(stopped, text) : null;
  const programOn = status === "running";
  const changed = (programOn || status === "ready") && snap.pico.ranCode !== null && !same;
  const canRestart = snap.mode === "run" && (programOn || status === "ready") && text.trim() !== "";
  const lines = lineCount(text);
  const typingHere = props.typing && sendFocus;
  const canSend = programOn;
  useEffect(() => {
    if (!canSend) setSendFocus(false);
  }, [canSend]);
  const reads = readsInput(snap.pico.ranCode ?? text);
  const talk = stopped === null ? (real.showing && real.words.bad && real.words.more !== "" ? { plain: real.words.more, raw: "" } : null) : friendlyError(stopped, ran ?? text);
  const told = refused === null && hushed !== errorKey && !typingHere ? talk : null;
  const hideWhileSending = (element: HTMLElement | null) => {
    if (element !== null) element.style.display = typingHere ? "none" : "";
  };
  const put = (line: number) => (element: HTMLElement | null) => {
    if (element !== null) element.style.top = `${padTop + line * lineTall}px`;
  };
  const playWords = snap.running ? "Pause" : error !== null || failed ? "Try again" : snap.mode === "run" ? "Play from here" : "Play";
  const playName = snap.running ? "Pause the circuit and the code" : error !== null || failed ? "Play again: the code starts from the top" : snap.mode === "run" ? "Play from here: the circuit and the code carry on" : "Play the circuit and the code";
  const says =
    status === "loading"
      ? firmwareWords
      : failed
        ? (snap.pico.note ?? "The Pico stopped.")
        : error !== null
          ? error.line === null
            ? "Your code stopped."
            : `Your code stopped at line ${error.line}.`
          : changed
            ? "Your edits aren't running yet."
            : programOn
              ? snap.running
                ? "Running."
                : "Paused."
              : snap.pico.ranCode !== null
                ? (snap.pico.note ?? (snap.running ? "The program finished. The circuit runs on." : "The program finished."))
                : text.trim() === ""
                  ? "No code yet. Play runs just the circuit."
                  : "Play runs the circuit and this code.";
  const serialShown = real.showing ? real.serial : snap.pico.serial;
  const realSays = real.showing ? real.words.says : "";
  const note = realNote(real.words, real.showing);
  const printed = serialShown.lines.length;
  return (
    <div class={`cs-code${props.typing && !sendFocus ? " cs-code-typing" : ""}${printsOpen ? " cs-prints-open" : ""}`}>
      <div class="cs-code-bar" data-speed={snap.pico.speed === null ? "" : snap.pico.speed.toFixed(2)}>
        <button
          type="button"
          class={`cs-run-main cs-code-play${snap.running ? " cs-run-on" : ""}`}
          aria-label={playName}
          onClick={() => {
            push();
            setHushed(null);
            setRefused(null);
            real.hide();
            if (snap.running) controller.pause();
            else controller.play();
          }}
        >
          {snap.running ? <PauseIcon /> : <PlayIcon />}
          <span>{playWords}</span>
        </button>
        <RealPicoButton
          real={real}
          onRun={() => {
            push();
            setHushed(null);
            setRefused(null);
            foldPrints(true);
            real.run(cleanCode(latest.current));
          }}
        />
        <p class={`cs-code-says${(realSays === "" ? error !== null || failed : real.words.bad) ? " cs-code-bad" : ""}`} role="status">
          {realSays === "" ? says : realSays}
        </p>
        {canRestart ? (
          <button
            type="button"
            class={`cs-pill cs-code-restart${changed ? " cs-main" : ""}`}
            aria-label={changed ? "Restart the code with your edits" : "Restart the code from the top"}
            onClick={() => {
              push();
              setHushed(null);
              setRefused(null);
              controller.runCode();
            }}
          >
            Restart
          </button>
        ) : null}
      </div>
      <div
        ref={(element) => {
          scroller.current = element;
          hideWhileSending(element);
        }}
        class="cs-code-scroll"
      >
        <div class="cs-code-sheet">
          <div class="cs-gutter" aria-hidden="true">
            {Array.from({ length: lines }, (_, index) => (
              <span class={index + 1 === badLine ? "cs-gutter-bad" : index + 1 === flash ? "cs-gutter-look" : ""}>{index + 1}</span>
            ))}
          </div>
          <div class="cs-code-field">
            {badLine !== null ? <div ref={put(badLine - 1)} class="cs-code-band"></div> : null}
            {flash !== null && flash !== badLine ? <div ref={put(flash - 1)} class="cs-code-band cs-code-look"></div> : null}
            <textarea
              ref={area}
              class="cs-code-text"
              aria-label="The Pico's MicroPython code"
              autocapitalize="off"
              autocomplete="off"
              autocorrect="off"
              spellcheck={false}
              wrap="off"
              value={text}
              placeholder="Type MicroPython here, or tap Start with a blink."
              onInput={(event) => change((event.target as HTMLTextAreaElement).value)}
              onBlur={push}
              onFocus={() => {
                setSendFocus(false);
                requestAnimationFrame(keepCaret);
              }}
              onBeforeInput={(event) => {
                if ((event as InputEvent).inputType === "insertLineBreak") {
                  event.preventDefault();
                  edit("enter");
                }
              }}
              onKeyDown={(event) => {
                if (event.key === "Tab" && !event.ctrlKey && !event.altKey && !event.metaKey) {
                  event.preventDefault();
                  edit(event.shiftKey ? "dedent" : "indent");
                } else if (event.key === "Enter" && !event.isComposing && !event.shiftKey && !event.ctrlKey) {
                  event.preventDefault();
                  edit("enter");
                }
              }}
            />
          </div>
        </div>
        {text.trim() === "" ? (
          <button type="button" class="cs-pill cs-code-start" onClick={() => change(starterCode, { start: starterCode.length, end: starterCode.length })}>
            Start with a blink
          </button>
        ) : null}
      </div>
      {refused !== null || told !== null ? (
        <div class="cs-code-fault" role="alert">
          {told === null ? (
            <div class="cs-code-fault-top">
              <p class="cs-code-plain">{refused}</p>
              <button type="button" class="cs-round cs-small" aria-label="Hide this" onClick={() => setRefused(null)}>
                <CloseIcon />
              </button>
            </div>
          ) : (
            <>
              <div class="cs-code-fault-top">
                {errorAt !== null ? (
                  <button type="button" class="cs-pill cs-code-line" aria-label={`Go to line ${errorAt}`} onClick={() => goToLine(errorAt)}>
                    Line {errorAt}
                  </button>
                ) : null}
                <p class="cs-code-plain">{told.plain === null ? "Your code stopped with an error." : <Words text={told.plain} />}</p>
                <button type="button" class="cs-round cs-small" aria-label="Hide the error" onClick={() => setHushed(errorKey)}>
                  <CloseIcon />
                </button>
              </div>
              {told.raw !== "" ? <p class="cs-code-raw">{told.raw}</p> : null}
              {stopped !== null && !asRan && ran !== null ? <p class="cs-code-raw-note">That was before your latest edits.</p> : null}
              {stopped === null && real.words.go !== null ? (
                <a class="cs-pill cs-code-go" href={real.words.go.href}>
                  {real.words.go.words}
                </a>
              ) : null}
            </>
          )}
        </div>
      ) : null}
      <div ref={hideWhileSending} class="cs-keys" role="toolbar" aria-label="Keys for code">
        {keyRow.map((one) => (
          <button type="button" class={`cs-key${one.key === "indent" || one.key === "dedent" ? " cs-key-tab" : ""}`} aria-label={one.name} onPointerDown={(event) => event.preventDefault()} onClick={() => edit(one.key)}>
            {one.label}
          </button>
        ))}
        <button type="button" class="cs-key" aria-label="Undo" disabled={!props.canUndo && cleanCode(text) === props.code} onPointerDown={(event) => event.preventDefault()} onClick={() => history(true)}>
          <UndoIcon />
        </button>
        <button type="button" class="cs-key" aria-label="Redo" disabled={!props.canRedo} onPointerDown={(event) => event.preventDefault()} onClick={() => history(false)}>
          <RedoIcon />
        </button>
      </div>
      <div class="cs-code-under">
        <div class="cs-serial-top">
          <button type="button" class="cs-serial-fold" aria-expanded={printsOpen ? "true" : "false"} aria-label={printsOpen ? "What it prints: fold it to two lines" : "What it prints: open it out"} onClick={() => foldPrints(!printsOpen)}>
            {printsOpen ? <DownIcon /> : <UpIcon />}
            <h3>{real.showing ? "What your Pico prints" : "What it prints"}</h3>
            {printed > 0 ? <span class="cs-serial-count">{printed}</span> : null}
          </button>
          {serialShown.dropped > 0 ? <span class="cs-note">…dropped {serialShown.dropped}</span> : null}
          <button type="button" class="cs-pill cs-serial-clear" disabled={printed === 0 && serialShown.marks.length === 0 && (!real.showing || real.words.live)} onClick={() => (real.showing ? real.clear() : controller.clearSerial())}>
            Clear
          </button>
        </div>
        <div
          ref={serial}
          class="cs-serial"
          role="log"
          aria-label="What the program prints"
          tabIndex={0}
          onScroll={(event) => {
            const box = event.currentTarget as HTMLElement;
            stuck.current = box.scrollTop + box.clientHeight >= box.scrollHeight - 12;
          }}
        >
          <Printed serial={serialShown} />
        </div>
        {!real.showing && (printsOpen || reads) ? (
          <>
            <SendLine controller={controller} snap={snap} onFocused={setSendFocus} />
          </>
        ) : null}
        {note === "" ? null : (
          <p class="cs-real-note">
            <Words text={note} />
          </p>
        )}
        {printsOpen && !real.showing ? (
          <>
            {props.extra}
            <details class="cs-about">
              <summary>About this Pico</summary>
              <ul>
                {about.map((line) => (
                  <li>{line}</li>
                ))}
              </ul>
            </details>
          </>
        ) : null}
      </div>
    </div>
  );
}

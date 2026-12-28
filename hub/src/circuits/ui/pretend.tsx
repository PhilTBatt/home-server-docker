import type { ComponentChildren } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { gestureNames, hubModes, parseWandLine, pretend } from "../lessons.js";
import { aimToward, gestureWords, modeFrom, padFrom, quietPad, splitLines, wallPoint, type PadView, type WallAim } from "../lesson-run.js";
import { boardSaid, hubPosts, type BoardSaid, type HubPost } from "../board-files.js";
import { boardAsks, hubReplies } from "../pico-protocol.js";
import { DownIcon, UpIcon } from "./icons.js";
import { useSnapshot } from "./run-bar.js";
import { useStill } from "./run-layer.js";
import type { RunController } from "./run-controller.js";

function useLines(controller: RunController, onLines: (lines: readonly string[]) => void, onFresh: () => void): void {
  const lines = useRef(onLines);
  const fresh = useRef(onFresh);
  lines.current = onLines;
  fresh.current = onFresh;
  useEffect(() => {
    let part = "";
    return controller.on((event) => {
      if (event.type === "serial") {
        const split = splitLines(part, event.text);
        part = split.part;
        if (split.lines.length > 0) lines.current(split.lines);
      } else if (event.type === "reset" || (event.type === "program" && event.state === "started")) {
        part = "";
        fresh.current();
      }
    });
  }, [controller]);
}

function Panel({ title, says, shut, away = false, onShut, children }: { title: string; says: string; shut: boolean; away?: boolean | undefined; onShut: (shut: boolean) => void; children: ComponentChildren }) {
  return (
    <section class={`cs-pretend${shut ? " cs-pretend-shut" : ""}`} aria-label={title} hidden={away}>
      <button type="button" class="cs-pretend-top" aria-expanded={shut ? "false" : "true"} onClick={() => onShut(!shut)}>
        <span class="cs-pretend-name">{title}</span>
        <span class="cs-pretend-says">{says}</span>
        {shut ? <UpIcon /> : <DownIcon />}
      </button>
      <div class="cs-pretend-body" hidden={shut}>
        {children}
      </div>
    </section>
  );
}

export type PretendProps = { controller: RunController; shut: boolean; away?: boolean; onShut: (shut: boolean) => void };

export function PretendPad({ controller, shut, away, onShut }: PretendProps) {
  const [view, setView] = useState<PadView>(quietPad);
  useLines(
    controller,
    (lines) => setView((before) => padFrom(before, lines)),
    () => setView(quietPad),
  );
  return (
    <Panel title="Pretend hub" says={pretend.pad ?? ""} shut={shut} away={away} onShut={onShut}>
      <div class="cs-pad">
        <ol class="cs-pad-keys" aria-label="Keys the pad says are down">
          {view.down.map((down, index) => (
            <li key={index} class={`cs-pad-key${down ? " cs-pad-down" : ""}${index === view.down.length - 1 && view.muted ? " cs-pad-muted" : ""}`} aria-label={`Key ${index + 1} ${down ? "down" : "up"}`}>
              {index + 1}
            </li>
          ))}
        </ol>
        <p class={`cs-pad-state${view.muted ? " cs-pad-state-muted" : ""}`} role="status">
          {view.heard === 0 ? "Nothing heard from the pad yet" : view.muted ? "Jarvis muted" : "Jarvis unmuted"}
        </p>
      </div>
    </Panel>
  );
}

export function PretendModes({ controller, shut, away, onShut, chosen, onMode }: PretendProps & { chosen: string | null; onMode: (mode: string) => void }) {
  const [printed, setPrinted] = useState<string | null>(null);
  const running = useSnapshot(controller).pico.status === "running";
  useLines(
    controller,
    (lines) => setPrinted((before) => modeFrom(before, lines)),
    () => setPrinted(null),
  );
  const said = !running ? "Run the code first: the buttons send their lines to a running program." : printed === null ? "The code hasn't printed a mode yet" : chosen !== null && chosen !== printed ? `Sent mode ${chosen}. The code printed: mode ${printed}` : `The code printed: mode ${printed}`;
  return (
    <Panel title="Pretend hub" says={pretend.lights ?? ""} shut={shut} away={away} onShut={onShut}>
      <div class="cs-modes" role="group" aria-label="The hub's modes. Each sends a line such as mode gaming to the Pico">
        {hubModes.map((mode) => (
          <button key={mode} type="button" class="cs-pill cs-mode" disabled={!running} aria-pressed={running && mode === printed ? "true" : "false"} onClick={() => onMode(mode)}>
            {mode}
          </button>
        ))}
      </div>
      <p class="cs-pad-state" role="status">
        {said}
      </p>
    </Panel>
  );
}

const hubAnswers: readonly { name: string; reply: number }[] = [
  { name: "Hub says yes", reply: hubReplies.fine },
  { name: "Wrong token", reply: 401 },
  { name: "Hub broken", reply: 500 },
  { name: "Hub not there", reply: hubReplies.unreachable },
];

export function PretendHub({ controller, shut, away, onShut, says }: PretendProps & { says: string }) {
  const [last, setLast] = useState<HubPost | null>(null);
  const [count, setCount] = useState(0);
  const [reply, setReply] = useState<number>(hubReplies.fine);
  useLines(
    controller,
    (lines) => {
      const posts = hubPosts(lines.join("\n"));
      const newest = posts[posts.length - 1];
      if (newest !== undefined) {
        setLast(newest);
        setCount((before) => before + posts.length);
      } else {
        const status = hubPosts(`would post: null\n${lines.join("\n")}`)[0]?.status ?? null;
        if (status !== null) setLast((before) => (before === null || before.status !== null ? before : { ...before, status }));
      }
    },
    () => {
      setLast(null);
      setCount(0);
    },
  );
  useEffect(() => () => controller.setHubReply(hubReplies.fine), [controller]);
  const answer = last === null ? "" : last.status === null ? " No answer came back." : last.status === 204 ? " The hub took it (204)." : last.status === 401 ? " The hub refused the token (401)." : ` The hub answered ${last.status}.`;
  return (
    <Panel title="Pretend hub" says={says} shut={shut} away={away} onShut={onShut}>
      <div class="cs-modes" role="group" aria-label="How the pretend hub answers the board's next post">
        {hubAnswers.map((one) => (
          <button
            key={one.name}
            type="button"
            class="cs-pill cs-mode"
            aria-pressed={reply === one.reply ? "true" : "false"}
            onClick={() => {
              setReply(one.reply);
              controller.setHubReply(one.reply);
            }}
          >
            {one.name}
          </button>
        ))}
      </div>
      <p class="cs-pad-state" role="status">
        {last === null ? "Nothing posted yet" : `Post ${count}: ${JSON.stringify(last.body)}.${answer}`}
      </p>
    </Panel>
  );
}

const boardQuestions: readonly { name: string; ask: number }[] = [
  { name: "Ask the board", ask: boardAsks.doorway },
  { name: "Ask for another page", ask: boardAsks.elsewhere },
];

export function saidWords(said: BoardSaid | null, count: number): string {
  if (said === null) return "Nothing asked yet";
  if (said.status !== 200) return `Answer ${count}: ${said.status}, nothing there.`;
  const body = typeof said.body === "object" && said.body !== null ? (said.body as Record<string, unknown>) : {};
  if (typeof body.clear !== "boolean" || typeof body.shut !== "boolean") return `Answer ${count}: ${said.status}, but not a reading.`;
  return `Answer ${count}: the doorway is ${body.clear ? "clear" : "not clear"} and the door is ${body.shut ? "shut" : "not shut"}.`;
}

export function PretendAsker({ controller, shut, away, onShut, says }: PretendProps & { says: string }) {
  const [last, setLast] = useState<BoardSaid | null>(null);
  const [count, setCount] = useState(0);
  const running = useSnapshot(controller).pico.status === "running";
  useLines(
    controller,
    (lines) => {
      const said = boardSaid(lines.join("\n"));
      const newest = said[said.length - 1];
      if (newest === undefined) return;
      setLast(newest);
      setCount((before) => before + said.length);
    },
    () => {
      setLast(null);
      setCount(0);
    },
  );
  return (
    <Panel title="Pretend hub" says={says} shut={shut} away={away} onShut={onShut}>
      <div class="cs-modes" role="group" aria-label="Questions the pretend hub can ask the board">
        {boardQuestions.map((one) => (
          <button key={one.name} type="button" class="cs-pill cs-mode" disabled={!running} onClick={() => controller.askBoard(one.ask)}>
            {one.name}
          </button>
        ))}
      </div>
      <p class="cs-pad-state" role="status">
        {running ? saidWords(last, count) : "Run the code first: the board answers only while its program runs."}
      </p>
    </Panel>
  );
}

type Ripple = { words: string; at: number; x: number; y: number; centre: boolean };

const rippleMs = 900;

export function PretendWall({ controller, shut, away, onShut, children }: PretendProps & { children?: ComponentChildren }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [last, setLast] = useState<string | null>(null);
  const scene = useRef<{ aim: WallAim | null; target: WallAim | null; ripples: Ripple[]; frame: number; drawnAt: number }>({ aim: null, target: null, ripples: [], frame: 0, drawnAt: 0 });
  const still = useStill();

  const draw = (now: number) => {
    const here = scene.current;
    here.frame = 0;
    const element = canvas.current;
    const context = element?.getContext("2d") ?? null;
    if (element === null || context === null) return;
    const ratio = Math.min(3, window.devicePixelRatio || 1);
    const width = Math.max(1, Math.round(element.clientWidth * ratio));
    const height = Math.max(1, Math.round(element.clientHeight * ratio));
    if (element.width !== width || element.height !== height) {
      element.width = width;
      element.height = height;
    }
    if (here.target !== null) here.aim = still ? here.target : aimToward(here.aim, here.target, now - here.drawnAt);
    here.drawnAt = now;
    here.ripples = here.ripples.filter((ripple) => now - ripple.at < rippleMs);
    context.fillStyle = "#04070c";
    context.fillRect(0, 0, width, height);
    context.strokeStyle = "rgba(95, 212, 244, 0.09)";
    context.lineWidth = ratio;
    context.beginPath();
    context.moveTo(width / 2, 0);
    context.lineTo(width / 2, height);
    context.moveTo(0, height / 2);
    context.lineTo(width, height / 2);
    context.stroke();
    context.font = `${Math.round(12 * ratio)}px Inter, system-ui, sans-serif`;
    context.textAlign = "center";
    for (const ripple of here.ripples) {
      const age = (now - ripple.at) / rippleMs;
      context.strokeStyle = ripple.centre ? `rgba(245, 213, 71, ${1 - age})` : `rgba(228, 236, 245, ${1 - age})`;
      context.lineWidth = 2 * ratio;
      context.beginPath();
      context.arc(ripple.x * width, ripple.y * height, (still ? 16 : 8 + age * 26) * ratio, 0, Math.PI * 2);
      context.stroke();
      context.fillStyle = ripple.centre ? `rgba(245, 213, 71, ${1 - age * 0.6})` : `rgba(228, 236, 245, ${1 - age * 0.6})`;
      const above = ripple.y * height > 34 * ratio;
      context.fillText(ripple.words, Math.min(width - 40 * ratio, Math.max(40 * ratio, ripple.x * width)), ripple.y * height + (above ? -20 : 32) * ratio);
    }
    if (here.aim !== null) {
      const spot = wallPoint(here.aim, width, height);
      const glow = context.createRadialGradient(spot.x, spot.y, 0, spot.x, spot.y, 22 * ratio);
      glow.addColorStop(0, "rgba(160, 236, 255, 0.95)");
      glow.addColorStop(0.25, "rgba(95, 212, 244, 0.55)");
      glow.addColorStop(1, "rgba(95, 212, 244, 0)");
      context.fillStyle = glow;
      context.beginPath();
      context.arc(spot.x, spot.y, 22 * ratio, 0, Math.PI * 2);
      context.fill();
    }
    const moving = here.aim !== null && here.target !== null && Math.hypot(here.aim.x - here.target.x, here.aim.y - here.target.y) > 0.004;
    if (moving || here.ripples.length > 0) here.frame = requestAnimationFrame(draw);
  };
  const ask = () => {
    const here = scene.current;
    if (here.frame !== 0 || shut) return;
    if (performance.now() - here.drawnAt > 200) here.drawnAt = performance.now() - 16;
    here.frame = requestAnimationFrame(draw);
  };
  const asking = useRef(ask);
  asking.current = ask;

  useLines(
    controller,
    (lines) => {
      const here = scene.current;
      let said: string | null = null;
      for (const line of lines) {
        const signal = parseWandLine(line);
        const at = here.aim ?? here.target ?? { x: 0, y: 0 };
        if (signal !== null && signal.kind === "move") here.target = { x: signal.x, y: signal.y };
        else if (signal !== null && gestureNames.includes(signal.name)) {
          const words = gestureWords[signal.name] ?? signal.name;
          here.ripples.push({ words, at: performance.now(), x: (at.x + 1) / 2, y: (at.y + 1) / 2, centre: false });
          said = words;
        } else if (line.trim() === "centre") {
          here.target = { x: 0, y: 0 };
          here.ripples.push({ words: "recentred", at: performance.now(), x: 0.5, y: 0.5, centre: true });
          said = "recentred";
        }
      }
      if (said !== null) setLast(said);
      asking.current();
    },
    () => {
      scene.current.aim = null;
      scene.current.target = null;
      scene.current.ripples = [];
      setLast(null);
      asking.current();
    },
  );
  useEffect(() => {
    asking.current();
    const again = () => asking.current();
    window.addEventListener("resize", again);
    return () => {
      window.removeEventListener("resize", again);
      if (scene.current.frame !== 0) cancelAnimationFrame(scene.current.frame);
      scene.current.frame = 0;
    };
  }, [shut, away]);
  return (
    <Panel title="Pretend wall" says={pretend.glove ?? ""} shut={shut} away={away} onShut={onShut}>
      <div class="cs-wall-row">
        <div class="cs-wall">
          <canvas ref={canvas} class="cs-wall-canvas" aria-label="The pretend wall: a dot that follows the move lines"></canvas>
          <p class="cs-wall-last" role="status">
            {last === null ? "no gesture yet" : last}
          </p>
        </div>
        {children}
      </div>
    </Panel>
  );
}
